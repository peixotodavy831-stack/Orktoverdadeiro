// Lógica pura (sem React/DOM) da Inbox: filtros, contagens, ações pendentes, texto de apoio.
// Mantida separada para ser testável com node:test.
import type { InboxApprovalTask, InboxConversation } from './inbox-api';
import { MAX_REPLY_LENGTH, normalizeReply } from './inbox-api';

export type InboxFilter = 'all' | 'unread' | 'urgent' | 'risk';

export const URGENT_PRIORITY_THRESHOLD = 30;
export const POLL_INTERVAL_MS = 15_000;

export function isPendingTask(task: Pick<InboxApprovalTask, 'status'>): boolean {
  return task.status === 'pending';
}

/** Contagem exibida no badge de navegação (sempre length de pendentes, nunca truthiness do array). */
export function countPendingApprovals(tasks: readonly InboxApprovalTask[]): number {
  return tasks.filter(isPendingTask).length;
}

export function pendingApprovalsFor(tasks: readonly InboxApprovalTask[], conversationId: string): InboxApprovalTask[] {
  return tasks.filter(t => isPendingTask(t) && t.conversationId === conversationId);
}

export function isUnread(c: Pick<InboxConversation, 'unreadCount'>): boolean {
  return c.unreadCount > 0;
}

export function isUrgent(c: Pick<InboxConversation, 'priorityScore'>): boolean {
  return c.priorityScore !== null && c.priorityScore >= URGENT_PRIORITY_THRESHOLD;
}

export function hasRisk(c: Pick<InboxConversation, 'riskScore'>): boolean {
  return c.riskScore !== null && c.riskScore > 0;
}

/** Filtros "urgentes" e "com risco" só existem se a API trouxe esses campos (a lista atual não traz). */
export function availableFilters(conversations: readonly InboxConversation[]): InboxFilter[] {
  const filters: InboxFilter[] = ['all', 'unread'];
  if (conversations.some(c => c.priorityScore !== null)) filters.push('urgent');
  if (conversations.some(c => c.riskScore !== null)) filters.push('risk');
  return filters;
}

export function filterCounts(conversations: readonly InboxConversation[]): Record<InboxFilter, number> {
  return {
    all: conversations.length,
    unread: conversations.filter(isUnread).length,
    urgent: conversations.filter(isUrgent).length,
    risk: conversations.filter(hasRisk).length,
  };
}

function norm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function digits(value: string): string {
  return value.replace(/\D+/g, '');
}

export function matchesQuery(c: InboxConversation, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const haystack = norm(`${c.contactName} ${c.contactPhone} ${c.lastMessage}`);
  if (haystack.includes(norm(q))) return true;
  const qd = digits(q);
  return qd.length >= 3 && digits(c.contactPhone).includes(qd);
}

export function filterConversations(
  conversations: readonly InboxConversation[],
  filter: InboxFilter,
  query = '',
): InboxConversation[] {
  return conversations.filter(c => {
    if (!matchesQuery(c, query)) return false;
    switch (filter) {
      case 'unread':
        return isUnread(c);
      case 'urgent':
        return isUrgent(c);
      case 'risk':
        return hasRisk(c);
      default:
        return true;
    }
  });
}

/** Conversas que aguardam o operador primeiro; a ordem original é preservada dentro de cada grupo. */
export function sortAwaitingFirst<T extends { id: string }>(items: readonly T[], awaiting: ReadonlySet<string>): T[] {
  return [...items.filter(i => awaiting.has(i.id)), ...items.filter(i => !awaiting.has(i.id))];
}

/** Ids de conversa com aprovação pendente (ignora as já decididas/agendadas, quando passadas em `skip`). */
export function conversationsAwaiting(tasks: readonly InboxApprovalTask[], skip: ReadonlySet<string> = new Set()): Set<string> {
  return new Set(tasks.filter(t => isPendingTask(t) && !skip.has(t.id)).map(t => t.conversationId));
}

// ───────────── Ações pendentes (anti duplo clique) ─────────────

export type ActionKind = 'approve' | 'reject' | 'send';

export function actionKey(kind: ActionKind, id: string): string {
  return `${kind}:${id}`;
}

/** Há alguma ação em andamento para esta tarefa (aprovar OU rejeitar)? */
export function isTaskBusy(pending: ReadonlySet<string>, taskId: string): boolean {
  return pending.has(actionKey('approve', taskId)) || pending.has(actionKey('reject', taskId));
}

export function addPending(pending: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(pending);
  next.add(key);
  return next;
}

export function removePending(pending: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(pending);
  next.delete(key);
  return next;
}

// ───────────── Resposta do operador ─────────────

export type ReplyCheck =
  | { ok: true; content: string; reason?: undefined }
  | { ok: false; reason: string; content?: undefined };

export function checkReply(raw: string, sending: boolean): ReplyCheck {
  if (sending) return { ok: false, reason: 'Envio em andamento.' };
  const content = normalizeReply(raw);
  if (!content) return { ok: false, reason: 'Escreva uma mensagem antes de enviar.' };
  if (content.length > MAX_REPLY_LENGTH) {
    return { ok: false, reason: `A mensagem excede ${MAX_REPLY_LENGTH} caracteres.` };
  }
  return { ok: true, content };
}

// ───────────── Polling ─────────────

/** Polling só roda com a aba visível e a Inbox habilitada. */
export function shouldPoll(enabled: boolean, visibilityState: string): boolean {
  return enabled && visibilityState === 'visible';
}

// ───────────── Apresentação (texto) ─────────────

export function formatRelativeTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 0) return 'agora';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `${mins}m atrás`;
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) return `${hours}h atrás`;
  return date.toLocaleDateString('pt-BR');
}

export function formatPhoneBR(phone: string): string {
  const d = digits(phone);
  const m = d.match(/^(?:55)?(\d{2})(9?\d{4})(\d{4})$/);
  if (!m) return phone;
  return `(${m[1]}) ${m[2]}-${m[3]}`;
}

export function conversationTitle(c: Pick<InboxConversation, 'contactName' | 'contactPhone'>): string {
  return c.contactName.trim() || formatPhoneBR(c.contactPhone) || 'Contato sem nome';
}

/** Primeiro nome para frases como "O que Mariana vai ler"; telefone ou vazio vira "o cliente". */
export function contactFirstName(label: string | null | undefined): string {
  const first = (label ?? '').trim().split(/\s+/)[0] ?? '';
  if (!first || /^[\d(+]/.test(first)) return 'o cliente';
  return first;
}

export function taskTypeLabel(taskType: string): string {
  switch (taskType) {
    case 'response_suggestion':
      return 'Sugestão de resposta';
    case 'action_execution':
      return 'Execução de ação';
    case 'discount_approval':
      return 'Aprovação de desconto';
    case 'strategy_change':
      return 'Mudança de estratégia';
    default:
      return taskType.replace(/_/g, ' ');
  }
}

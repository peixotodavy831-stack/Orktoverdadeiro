// Contrato único entre a API da Inbox (backend/core-app.ts) e a UI.
//
// A API devolve linhas em snake_case (contact_name, priority_score, proposed_content...).
// Este módulo é a ÚNICA fronteira: valida a resposta com zod, converte para os tipos
// da UI (camelCase) e concentra as chamadas HTTP autenticadas (Bearer do Supabase).
//
// Rotas usadas (todas reais, nenhuma /api/orkto/* de simulação):
//   GET  /api/conversations
//   GET  /api/conversations/:id
//   GET  /api/approval-tasks
//   POST /api/approval-tasks/:id/approve
//   POST /api/approval-tasks/:id/reject
//   POST /api/conversations/:id/send
import { z } from 'zod';

// ───────────────────────────── Tipos da UI ─────────────────────────────

export type MoodState = 'green' | 'yellow' | 'red' | 'blue' | 'neutral';
export type MessageRole = 'contact' | 'operator' | 'bot' | 'system';
export type MessageDirection = 'incoming' | 'outgoing' | 'internal';

export interface InboxConversation {
  id: string;
  contactName: string;
  contactPhone: string;
  status: string;
  sourceChannel: string;
  mood: MoodState;
  /** A lista não traz prioridade/risco; o detalhe traz. null = desconhecido. */
  priorityScore: number | null;
  priorityReason: string | null;
  riskScore: number | null;
  lastMessage: string;
  lastMessageAt: string | null;
  unreadCount: number;
  messageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface InboxMessage {
  id: string;
  conversationId: string;
  senderRole: MessageRole;
  direction: MessageDirection;
  content: string;
  messageType: string;
  sentAt: string;
  readAt: string | null;
  senderName: string | null;
  botName: string | null;
  approvalTaskId: string | null;
}

export interface InboxApprovalTask {
  id: string;
  conversationId: string;
  taskType: string;
  botName: string;
  proposedContent: string;
  reason: string;
  policyApplied: string;
  /** pending | approved | rejected | edited | scheduled | cancelled (texto livre vindo do banco) */
  status: string;
  createdAt: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

export interface InboxConversationDetail extends InboxConversation {
  messages: InboxMessage[];
  approvalTasks: InboxApprovalTask[];
}

// ───────────────────────────── Schemas (zod) ─────────────────────────────

const MOODS: readonly MoodState[] = ['green', 'yellow', 'red', 'blue', 'neutral'];

/** string | null | undefined -> string ('' quando ausente) */
const text = z.string().nullish().transform(v => v ?? '');
/** string | null | undefined -> string | null (vazio vira null) */
const optText = z.string().nullish().transform(v => (v && v.length > 0 ? v : null));
/** numeric do Postgres chega como number ou string; ausente/inválido -> null */
const optNumber = z.unknown().transform(v => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
});
const count = optNumber.transform(v => (v === null ? 0 : v));

const moodSchema = z
  .string()
  .nullish()
  .transform((v): MoodState => (v && (MOODS as readonly string[]).includes(v) ? (v as MoodState) : 'neutral'));

const roleSchema = z
  .string()
  .nullish()
  .transform((v): MessageRole =>
    v === 'contact' || v === 'operator' || v === 'bot' || v === 'system' ? v : 'system',
  );

const directionSchema = z
  .string()
  .nullish()
  .transform((v): MessageDirection =>
    v === 'incoming' || v === 'outgoing' || v === 'internal' ? v : 'internal',
  );

const conversationRowSchema = z.object({
  id: z.string().min(1),
  contact_name: text,
  contact_phone: text,
  status: z.string().nullish().transform(v => v || 'open'),
  source_channel: z.string().nullish().transform(v => v || 'whatsapp'),
  mood_state: moodSchema,
  priority_score: optNumber,
  priority_reason: optText,
  risk_score: optNumber,
  last_message: text,
  last_message_at: optText,
  unread_count: count,
  message_count: count,
  created_at: optText,
  updated_at: optText,
});

const messageRowSchema = z.object({
  id: z.string().min(1),
  conversation_id: text,
  sender_role: roleSchema,
  direction: directionSchema,
  content: text,
  message_type: z.string().nullish().transform(v => v || 'text'),
  sent_at: optText,
  created_at: optText,
  read_at: optText,
  sender_name: optText,
  bot_name: optText,
  approval_task_id: optText,
});

const taskRowSchema = z.object({
  id: z.string().min(1),
  conversation_id: text,
  task_type: z.string().nullish().transform(v => v || 'response_suggestion'),
  bot_name: text,
  proposed_content: text,
  reason: text,
  policy_applied: text,
  status: z.string().nullish().transform(v => v || 'pending'),
  created_at: optText,
  decided_at: optText,
  decision_reason: optText,
});

const conversationListSchema = z.array(conversationRowSchema);
const taskListSchema = z.array(taskRowSchema);
const conversationDetailSchema = conversationRowSchema.extend({
  messages: z.array(messageRowSchema).nullish().transform(v => v ?? []),
  approval_tasks: z.array(taskRowSchema).nullish().transform(v => v ?? []),
});

// ───────────────────────────── Mapeadores ─────────────────────────────

type ConversationRow = z.infer<typeof conversationRowSchema>;
type MessageRow = z.infer<typeof messageRowSchema>;
type TaskRow = z.infer<typeof taskRowSchema>;

export function mapConversation(row: ConversationRow): InboxConversation {
  return {
    id: row.id,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    status: row.status,
    sourceChannel: row.source_channel,
    mood: row.mood_state,
    priorityScore: row.priority_score,
    priorityReason: row.priority_reason,
    riskScore: row.risk_score,
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
    unreadCount: row.unread_count,
    messageCount: row.message_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMessage(row: MessageRow, fallbackConversationId = ''): InboxMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id || fallbackConversationId,
    senderRole: row.sender_role,
    direction: row.direction,
    content: row.content,
    messageType: row.message_type,
    sentAt: row.sent_at ?? row.created_at ?? '',
    readAt: row.read_at,
    senderName: row.sender_name,
    botName: row.bot_name,
    approvalTaskId: row.approval_task_id,
  };
}

export function mapApprovalTask(row: TaskRow): InboxApprovalTask {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    taskType: row.task_type,
    botName: row.bot_name,
    proposedContent: row.proposed_content,
    reason: row.reason,
    policyApplied: row.policy_applied,
    status: row.status,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    decisionReason: row.decision_reason,
  };
}

export class InboxApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'InboxApiError';
    this.status = status;
  }
}

function describeZodError(error: z.ZodError): string {
  const first = error.issues[0];
  const where = first?.path.length ? ` (${first.path.join('.')})` : '';
  return `Resposta inesperada do servidor${where}.`;
}

export function parseConversationList(payload: unknown): InboxConversation[] {
  const parsed = conversationListSchema.safeParse(payload);
  if (!parsed.success) throw new InboxApiError(describeZodError(parsed.error));
  return parsed.data.map(mapConversation);
}

export function parseConversationDetail(payload: unknown): InboxConversationDetail {
  const parsed = conversationDetailSchema.safeParse(payload);
  if (!parsed.success) throw new InboxApiError(describeZodError(parsed.error));
  const row = parsed.data;
  const base = mapConversation(row);
  const messages = row.messages
    .map(m => mapMessage(m, row.id))
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  return {
    ...base,
    messageCount: base.messageCount || messages.length,
    lastMessage: base.lastMessage || messages[messages.length - 1]?.content.slice(0, 100) || '',
    lastMessageAt: base.lastMessageAt ?? messages[messages.length - 1]?.sentAt ?? null,
    messages,
    approvalTasks: row.approval_tasks.map(mapApprovalTask),
  };
}

export function parseApprovalTaskList(payload: unknown): InboxApprovalTask[] {
  const parsed = taskListSchema.safeParse(payload);
  if (!parsed.success) throw new InboxApiError(describeZodError(parsed.error));
  return parsed.data.map(mapApprovalTask);
}

// ───────────────────────────── HTTP ─────────────────────────────

export interface InboxApiClient {
  /** Token Bearer do Supabase (null = sem sessão). */
  getToken: () => Promise<string | null>;
  /** Injetável em testes. */
  fetchImpl?: typeof fetch;
}

export const MAX_REPLY_LENGTH = 4000;

async function readErrorMessage(res: Response): Promise<string | null> {
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string' && body.error.trim()) return body.error;
  } catch {
    // corpo não é JSON
  }
  return null;
}

function statusMessage(status: number, serverMessage: string | null): string {
  if (status === 401 || status === 403) return 'Sessão expirada. Entre novamente para continuar.';
  if (status === 404) return serverMessage || 'Item não encontrado ou já processado.';
  if (status === 429) return 'Muitas requisições. Aguarde alguns segundos e tente de novo.';
  if (status >= 500) return serverMessage || 'Erro no servidor. Tente novamente em instantes.';
  return serverMessage || `Falha na requisição (HTTP ${status}).`;
}

async function request(
  client: InboxApiClient,
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<unknown> {
  const token = await client.getToken();
  if (!token) throw new InboxApiError('Sessão expirada. Entre novamente para continuar.', 401);
  const doFetch = client.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(path, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new InboxApiError('Sem conexão com o servidor. Verifique sua internet.');
  }
  if (!res.ok) {
    throw new InboxApiError(statusMessage(res.status, await readErrorMessage(res)), res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new InboxApiError('Resposta inválida do servidor.', res.status);
  }
}

export async function fetchConversations(client: InboxApiClient): Promise<InboxConversation[]> {
  return parseConversationList(await request(client, '/api/conversations'));
}

export async function fetchConversation(client: InboxApiClient, id: string): Promise<InboxConversationDetail> {
  return parseConversationDetail(await request(client, `/api/conversations/${encodeURIComponent(id)}`));
}

export async function fetchApprovalTasks(client: InboxApiClient): Promise<InboxApprovalTask[]> {
  return parseApprovalTaskList(await request(client, '/api/approval-tasks'));
}

export async function approveTask(client: InboxApiClient, taskId: string, reason = 'Aprovado pelo operador'): Promise<void> {
  await request(client, `/api/approval-tasks/${encodeURIComponent(taskId)}/approve`, { method: 'POST', body: { reason } });
}

export async function rejectTask(client: InboxApiClient, taskId: string, reason = 'Rejeitado pelo operador'): Promise<void> {
  await request(client, `/api/approval-tasks/${encodeURIComponent(taskId)}/reject`, { method: 'POST', body: { reason } });
}

export function normalizeReply(content: string): string {
  return content.trim();
}

/** Resposta do operador: POST /api/conversations/:id/send (nunca o webhook de entrada). */
export async function sendOperatorMessage(client: InboxApiClient, conversationId: string, content: string): Promise<void> {
  const normalized = normalizeReply(content);
  if (!normalized) throw new InboxApiError('Escreva uma mensagem antes de enviar.');
  if (normalized.length > MAX_REPLY_LENGTH) {
    throw new InboxApiError(`A mensagem excede ${MAX_REPLY_LENGTH} caracteres.`);
  }
  await request(client, `/api/conversations/${encodeURIComponent(conversationId)}/send`, {
    method: 'POST',
    body: { content: normalized },
  });
}

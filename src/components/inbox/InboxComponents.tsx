// ORKTO Inbox · componentes da lista, da conversa e do cartão de aprovação.
// Superfície escura própria (tokens bg/surface/surface-2/line); laranja só para a ação principal,
// o item selecionado e "aguarda você". Estado nunca depende só de cor: sempre ícone + texto.
import React from 'react';
import { AlertCircle, Check, ChevronRight, Clock, Inbox as InboxIcon, Sparkles, Undo2 } from 'lucide-react';
import type { InboxApprovalTask, MoodState } from '../../lib/inbox-api';
import {
  contactFirstName,
  conversationTitle,
  formatRelativeTime,
  taskTypeLabel,
} from '../../lib/inbox-state';
import type { DecisionKind } from '../../lib/inbox-undo';
import { stagedLabel } from '../../lib/inbox-undo';
import { Avatar } from '../ui/squircle';
import WiaMark from '../wia/WiaMark';

// ───────────── Humor e prioridade ─────────────

const MOOD_META: Record<MoodState, { label: string; dot: string; text: string }> = {
  green: { label: 'Ativo', dot: 'bg-ok', text: 'text-ok' },
  yellow: { label: 'Atenção', dot: 'bg-accent', text: 'text-accent' },
  red: { label: 'Urgente', dot: 'bg-danger', text: 'text-danger' },
  blue: { label: 'Fidelidade', dot: 'bg-fg-2', text: 'text-fg-2' },
  neutral: { label: 'Neutro', dot: 'bg-fg-3', text: 'text-fg-3' },
};

interface MoodRingProps {
  mood: MoodState;
  confidence?: number;
}

export function MoodRing({ mood = 'neutral' }: MoodRingProps) {
  const m = MOOD_META[mood] ?? MOOD_META.neutral;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-line-strong px-2.5 py-1 text-xs font-medium ${m.text}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
}

interface PriorityBadgeProps {
  score?: number | null;
  reason?: string | null;
}

/** Só aparece quando há prioridade relevante; texto em vez de número cru. */
export function PriorityBadge({ score = 0, reason = null }: PriorityBadgeProps) {
  if (score == null || score < 50) return null;
  const high = score >= 80;
  return (
    <span
      title={reason ?? undefined}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${high ? 'border-accent/40 text-accent' : 'border-line-strong text-fg-2'}`}
    >
      <Sparkles aria-hidden="true" className="h-3 w-3" />
      {high ? 'Prioridade alta' : 'Prioridade média'}
    </span>
  );
}

// ───────────── Mensagens ─────────────

interface MessageBubbleProps {
  content: string;
  direction: 'incoming' | 'outgoing' | 'internal';
  sender?: 'contact' | 'operator' | 'bot' | 'system';
  sender_name?: string;
  sent_at?: string;
  processed_by_agent?: boolean;
}

function clock(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function MessageBubble({ content, direction, sender = 'contact', sender_name, sent_at }: MessageBubbleProps) {
  const incoming = direction === 'incoming';
  const internal = direction === 'internal' || sender === 'system';
  if (internal) {
    return (
      <div className="my-2 flex justify-center">
        <span className="inline-flex max-w-[85%] items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-fg-3">
          <WiaMark size={16} className="h-4 w-4 rounded-sm" />
          {content}
        </span>
      </div>
    );
  }
  const who = sender === 'bot' ? 'WIA' : sender_name;
  return (
    <div className={`flex ${incoming ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`squircle max-w-[85%] px-4 py-2.5 sm:max-w-[70%] ${
          incoming
            ? 'rounded-[16px_16px_16px_6px] bg-surface-2 text-fg'
            : 'rounded-[16px_16px_6px_16px] border border-accent/25 bg-accent/10 text-fg'
        }`}
      >
        {!incoming && who && <p className="mb-0.5 text-xs font-medium text-fg-3">{who}</p>}
        <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed">{content}</p>
        {sent_at && <p className="mt-1 text-right text-xs text-fg-3">{clock(sent_at)}</p>}
      </div>
    </div>
  );
}

// ───────────── Lista de conversas ─────────────

interface ConversationItemProps {
  contactName: string;
  contactPhone: string;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  mood?: MoodState;
  priorityScore?: number | null;
  unreadCount?: number;
  /** Há aprovação pendente da WIA nesta conversa. */
  awaitingYou?: boolean;
  selected?: boolean;
  onClick?: () => void;
}

export function ConversationItem({
  contactName, contactPhone, lastMessage, lastMessageAt,
  unreadCount = 0, awaitingYou = false, selected = false, onClick,
}: ConversationItemProps) {
  const title = conversationTitle({ contactName, contactPhone });
  const unread = unreadCount > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? 'true' : undefined}
      className={`relative flex min-h-[68px] w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-[var(--duration-micro)] hover:bg-surface ${selected ? 'bg-surface-2' : ''}`}
    >
      {selected && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-accent" />}
      <Avatar label={title} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-[0.9375rem] ${unread || awaitingYou ? 'font-semibold text-fg' : 'font-medium text-fg'}`}>{title}</span>
          {lastMessageAt && <span className="shrink-0 text-xs text-fg-3">{formatRelativeTime(lastMessageAt)}</span>}
        </span>
        {lastMessage && <span className={`mt-0.5 block truncate text-[0.8125rem] ${unread ? 'text-fg' : 'text-fg-2'}`}>{lastMessage}</span>}
        {(awaitingYou || unread) && (
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {awaitingYou && (
              <span className="inline-flex items-center gap-1 rounded-chip border border-accent/40 px-2 py-0.5 text-xs font-medium text-accent">
                <Clock aria-hidden="true" className="h-3 w-3" />
                Aguarda você
              </span>
            )}
            {unread && (
              <span className="inline-flex items-center rounded-chip bg-surface-2 px-2 py-0.5 text-xs font-medium text-fg-2 ring-1 ring-inset ring-line-strong">
                {unreadCount > 1 ? `${unreadCount} novas` : '1 nova'}
              </span>
            )}
          </span>
        )}
      </span>
    </button>
  );
}

// ───────────── Cartão de aprovação ─────────────

export interface StagedView {
  kind: DecisionKind;
  secondsLeft: number;
  windowMs: number;
}

interface ApprovalCardProps {
  task: InboxApprovalTask;
  conversationLabel?: string | null;
  /** Chamada à API em andamento (depois da janela de desfazer). */
  busyAction?: DecisionKind | null;
  /** Decisão agendada: mostra contagem e "Desfazer". */
  staged?: StagedView | null;
  /** Alvo dos atalhos de teclado (Enter aprova, Esc/R rejeita). */
  active?: boolean;
  onApprove?: () => void;
  onReject?: () => void;
  onUndo?: () => void;
  onOpenConversation?: () => void;
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="ml-2 hidden rounded-chip border border-current/30 px-1.5 py-0.5 text-xs font-medium leading-none opacity-80 md:inline-block">
      {children}
    </kbd>
  );
}

export function ApprovalCard({
  task, conversationLabel, busyAction = null, staged = null, active = false,
  onApprove, onReject, onUndo, onOpenConversation,
}: ApprovalCardProps) {
  const busy = busyAction !== null;
  const locked = busy || staged !== null;
  const who = contactFirstName(conversationLabel);
  const hasWhy = !!(task.reason || task.policyApplied || task.botName);
  return (
    <article
      data-testid="approval-card"
      aria-label={`${taskTypeLabel(task.taskType)}${conversationLabel ? ` para ${conversationLabel}` : ''}`}
      className={`squircle relative overflow-hidden rounded-panel border bg-surface p-4 shadow-card sm:p-5 ${active && !locked ? 'border-accent/50' : 'border-line-strong'}`}
    >
      <header className="flex items-start gap-3">
        <WiaMark size={32} className="h-8 w-8 rounded-control bg-surface-2" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[0.9375rem] font-semibold leading-snug text-fg">{taskTypeLabel(task.taskType)}</h3>
          {conversationLabel && (
            onOpenConversation ? (
              <button type="button" data-compact onClick={onOpenConversation} className="touch-area inline-flex items-center gap-0.5 text-[0.8125rem] text-fg-2 hover:text-fg">
                {conversationLabel}
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            ) : (
              <p className="truncate text-[0.8125rem] text-fg-2">{conversationLabel}</p>
            )
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-chip border border-accent/40 px-2 py-1 text-xs font-medium text-accent">
          <Clock aria-hidden="true" className="h-3 w-3" />
          Aguarda você
        </span>
      </header>

      <section className="mt-4" aria-label={`O que ${who} vai ler`}>
        <p className="mb-1.5 text-xs font-medium text-fg-3">O que {who} vai ler</p>
        <div className="squircle rounded-[16px_16px_16px_6px] border border-dashed border-line-strong bg-bg/60 px-4 py-3">
          {task.proposedContent ? (
            <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-fg">{task.proposedContent}</p>
          ) : (
            <p className="text-[0.9375rem] italic text-fg-3">Esta sugestão não traz texto; ela pede uma ação.</p>
          )}
        </div>
      </section>

      {hasWhy && (
        <details className="group mt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.8125rem] text-fg-2 hover:text-fg [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform duration-[var(--duration-micro)] group-open:rotate-90" />
            Por que a WIA sugere isso
          </summary>
          <dl className="ml-5 space-y-2 border-l border-line pb-1 pl-4 text-[0.8125rem]">
            <div>
              <dt className="text-xs font-medium text-fg-3">Motivo</dt>
              <dd className="text-fg-2">{task.reason || 'Não informado.'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-fg-3">Regra aplicada</dt>
              <dd className="text-fg-2">{task.policyApplied || 'Nenhuma regra específica.'}</dd>
            </div>
            {task.botName && (
              <div>
                <dt className="text-xs font-medium text-fg-3">Gerada por</dt>
                <dd className="text-fg-2">{task.botName}</dd>
              </div>
            )}
          </dl>
        </details>
      )}

      <div className="mt-3" role="status" aria-live="polite">
        {staged ? (
          <div className="squircle rounded-card border border-line-strong bg-surface-2 p-3">
            <span className="sr-only">{stagedLabel(staged.kind, staged.secondsLeft)}</span>
            <div className="flex items-center gap-3" aria-hidden="true">
              <Check className="h-4 w-4 shrink-0 text-ok" />
              <p className="flex-1 text-[0.875rem] text-fg">
                {staged.kind === 'approve' ? 'Aprovando' : 'Rejeitando'} em {staged.secondsLeft}s
              </p>
            </div>
            <span aria-hidden="true" className="mt-2 block h-0.5 overflow-hidden rounded-full bg-line">
              <span
                className="block h-full origin-left bg-accent"
                style={{ animation: `orkto-countdown ${staged.windowMs}ms linear forwards` }}
              />
            </span>
            <button
              type="button"
              onClick={onUndo}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-control border border-ctl px-4 text-[0.875rem] font-semibold text-fg hover:bg-line"
            >
              <Undo2 aria-hidden="true" className="h-4 w-4" />
              Desfazer
            </button>
          </div>
        ) : busy ? (
          <p className="text-[0.8125rem] text-fg-2">{busyAction === 'approve' ? 'Registrando aprovação…' : 'Registrando rejeição…'}</p>
        ) : null}
      </div>

      {!staged && (
        <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onReject}
            disabled={locked || !onReject}
            aria-busy={busyAction === 'reject'}
            aria-keyshortcuts="Escape R"
            className="inline-flex min-h-11 items-center justify-center rounded-control border border-ctl px-5 text-[0.9375rem] font-semibold text-fg transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Rejeitar
            {active && <Kbd>Esc</Kbd>}
          </button>
          <button
            type="button"
            onClick={onApprove}
            disabled={locked || !onApprove}
            aria-busy={busyAction === 'approve'}
            aria-keyshortcuts="Enter"
            className="inline-flex min-h-12 items-center justify-center rounded-control bg-accent px-6 text-[0.9375rem] font-semibold text-on-accent transition-[filter,transform] duration-[var(--duration-micro)] hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Aprovar
            {active && <Kbd>Enter</Kbd>}
          </button>
        </div>
      )}
    </article>
  );
}

/** Esqueleto com a forma do cartão (nunca spinner). */
export function ApprovalCardSkeleton() {
  return (
    <div className="squircle rounded-panel border border-line bg-surface p-5" role="status" aria-label="Carregando aprovações">
      <div className="flex items-center gap-3">
        <div className="skeleton h-8 w-8 rounded-control" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-3.5 w-1/3 rounded-full" />
          <div className="skeleton h-3 w-1/4 rounded-full" />
        </div>
      </div>
      <div className="skeleton mt-4 h-20 rounded-card" />
      <div className="mt-4 flex justify-end gap-2">
        <div className="skeleton h-11 w-24 rounded-control" />
        <div className="skeleton h-12 w-28 rounded-control" />
      </div>
    </div>
  );
}

// ───────────── Estados: erro, vazio, carregando ─────────────

interface ErrorNoticeProps {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorNotice({ message, onRetry, onDismiss }: ErrorNoticeProps) {
  return (
    <div role="alert" className="squircle flex items-start gap-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-[0.875rem] text-fg">
      <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="-my-2 min-h-11 shrink-0 px-2 font-semibold underline underline-offset-2">Tentar de novo</button>
      )}
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Fechar aviso" className="-my-2 -mr-2 min-h-11 shrink-0 px-3 font-semibold">×</button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 text-fg-3" aria-hidden="true">{icon ?? <InboxIcon className="h-8 w-8" />}</div>
      <h3 className="text-[0.9375rem] font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-[0.8125rem] text-fg-2">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Esqueleto da lista de conversas: avatar + duas linhas por item. */
export function ConversationListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Carregando conversas" className="divide-y divide-line">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3" style={{ opacity: 1 - i * 0.12 }}>
          <div className="skeleton h-11 w-11 shrink-0 rounded-[28%]" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-1/2 rounded-full" />
            <div className="skeleton h-3 w-4/5 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Esqueleto da conversa aberta (bolhas). */
export function ConversationDetailSkeleton() {
  return (
    <div role="status" aria-label="Carregando conversa" className="space-y-3 p-4">
      <div className="skeleton h-12 w-3/5 rounded-[16px_16px_16px_6px]" />
      <div className="skeleton h-10 w-2/5 rounded-[16px_16px_16px_6px]" />
      <div className="skeleton ml-auto h-12 w-1/2 rounded-[16px_16px_6px_16px]" />
      <div className="skeleton h-10 w-1/3 rounded-[16px_16px_16px_6px]" />
    </div>
  );
}

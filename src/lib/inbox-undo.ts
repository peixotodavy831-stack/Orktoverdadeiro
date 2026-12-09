// Lógica pura (sem React/DOM) do cartão de aprovação: janela de desfazer e atalhos de teclado.
// Testável com node:test. O hook useInbox liga estes pedaços a timers e à API.
import type { InboxApprovalTask } from './inbox-api';
import { isPendingTask } from './inbox-state';

/** Tempo para desfazer antes de a decisão ser enviada à API. */
export const UNDO_WINDOW_MS = 6_000;

export type DecisionKind = 'approve' | 'reject';

export interface StagedDecision {
  taskId: string;
  kind: DecisionKind;
  startedAt: number;
  /** Instante em que a chamada à API deve ser feita se ninguém desfizer. */
  commitAt: number;
}

export type StagedMap = ReadonlyMap<string, StagedDecision>;

/** Agenda uma decisão. Se a tarefa já tem decisão agendada, nada muda (sem duplicar nem trocar). */
export function stageDecision(
  staged: StagedMap,
  taskId: string,
  kind: DecisionKind,
  now: number,
  windowMs: number = UNDO_WINDOW_MS,
): Map<string, StagedDecision> {
  const next = new Map(staged);
  if (!next.has(taskId)) next.set(taskId, { taskId, kind, startedAt: now, commitAt: now + windowMs });
  return next;
}

export function undoDecision(staged: StagedMap, taskId: string): Map<string, StagedDecision> {
  const next = new Map(staged);
  next.delete(taskId);
  return next;
}

export function remainingMs(decision: Pick<StagedDecision, 'commitAt'>, now: number): number {
  return Math.max(0, decision.commitAt - now);
}

/** Segundos inteiros para exibir ("6", "5", ... "1"); nunca mostra 0 enquanto ainda dá para desfazer. */
export function remainingSeconds(decision: Pick<StagedDecision, 'commitAt'>, now: number): number {
  return Math.ceil(remainingMs(decision, now) / 1000);
}

export function dueDecisions(staged: StagedMap, now: number): StagedDecision[] {
  return [...staged.values()].filter(d => d.commitAt <= now);
}

/** Tarefas que devem ser efetivadas imediatamente (ao sair da tela / fechar a aba). */
export function allStaged(staged: StagedMap): StagedDecision[] {
  return [...staged.values()];
}

// ───────────── Atalhos de teclado ─────────────

export type ShortcutAction = DecisionKind | null;

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  /** EventTarget do DOM (ou um objeto simples nos testes). */
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

const TEXT_TARGETS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const NATIVE_ENTER_TARGETS = new Set(['BUTTON', 'A', 'SUMMARY']);

/**
 * Enter aprova; Esc ou R rejeitam. Ignora digitação (campos de texto), combinações com
 * Ctrl/Cmd/Alt, tecla mantida pressionada e Enter sobre botão/link (que já tem ação nativa).
 */
export function shortcutFor(event: KeyEventLike): ShortcutAction {
  if (event.defaultPrevented || event.repeat) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const target = (event.target ?? null) as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = (target?.tagName ?? '').toUpperCase();
  if (TEXT_TARGETS.has(tag) || target?.isContentEditable) return null;
  if (event.key === 'Enter') return NATIVE_ENTER_TARGETS.has(tag) ? null : 'approve';
  if (event.key === 'Escape' || event.key === 'r' || event.key === 'R') return 'reject';
  return null;
}

/**
 * Cartão "ativo" (alvo dos atalhos): o preferido, se ainda estiver disponível; senão o primeiro
 * pendente que não esteja agendado nem em andamento.
 */
export function pickActiveTask(
  tasks: readonly InboxApprovalTask[],
  staged: StagedMap,
  isBusy: (taskId: string) => boolean,
  preferredId: string | null = null,
): InboxApprovalTask | null {
  const open = tasks.filter(t => isPendingTask(t) && !staged.has(t.id) && !isBusy(t.id));
  if (preferredId) {
    const preferred = open.find(t => t.id === preferredId);
    if (preferred) return preferred;
  }
  return open[0] ?? null;
}

/** Texto do estado agendado (leitor de tela e card). */
export function stagedLabel(kind: DecisionKind, seconds: number): string {
  const what = kind === 'approve' ? 'Aprovação' : 'Rejeição';
  return `${what} registrada em ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}. Você pode desfazer.`;
}

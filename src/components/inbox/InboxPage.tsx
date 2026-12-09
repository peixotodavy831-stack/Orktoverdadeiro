// ORKTO Inbox · lista de conversas, conversa e fila "Precisam de você".
// Dados vêm de um único hook (useInbox, instanciado no App) via prop `inbox`.
// A tela só renderiza e dispara ações; nenhuma chamada /api/orkto/* (simulação) existe aqui.
// Mobile primeiro: uma coluna por vez (lista -> conversa), com transição curta e botão Voltar de 44 px.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, MessageCircle, Search, Send } from 'lucide-react';
import {
  ApprovalCard,
  ApprovalCardSkeleton,
  ConversationDetailSkeleton,
  ConversationItem,
  ConversationListSkeleton,
  EmptyState,
  ErrorNotice,
  MessageBubble,
  MoodRing,
  PriorityBadge,
  type StagedView,
} from './InboxComponents';
import type { InboxController } from '../../hooks/useInbox';
import { MAX_REPLY_LENGTH, type InboxApprovalTask } from '../../lib/inbox-api';
import {
  actionKey,
  availableFilters,
  conversationTitle,
  conversationsAwaiting,
  filterConversations,
  filterCounts,
  formatPhoneBR,
  formatRelativeTime,
  isPendingTask,
  pendingApprovalsFor,
  sortAwaitingFirst,
  type InboxFilter,
} from '../../lib/inbox-state';
import { UNDO_WINDOW_MS, pickActiveTask, remainingSeconds, shortcutFor } from '../../lib/inbox-undo';
import { Avatar } from '../ui/squircle';

type ListFilter = 'needs' | InboxFilter;

const FILTER_LABELS: Record<ListFilter, string> = {
  needs: 'Precisam de você',
  all: 'Todas',
  unread: 'Não lidas',
  urgent: 'Urgentes',
  risk: 'Com risco',
};

interface InboxPageProps {
  inbox: InboxController;
  selectedConversationId: string | null;
  onSelectConversation: (id: string | null) => void;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export default function InboxPage({ inbox, selectedConversationId, onSelectConversation }: InboxPageProps) {
  const {
    conversations,
    approvalTasks,
    detail,
    pendingApprovalCount,
    stagedDecisions,
    loadingConversations,
    loadingApprovals,
    loadingDetail,
    conversationsError,
    approvalsError,
    detailError,
    actionError,
    clearActionError,
    pending,
    refresh,
    stageApprove,
    stageReject,
    undoDecision,
    flushStaged,
    sendReply,
  } = inbox;

  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [filter, setFilter] = useState<ListFilter | null>(null);
  const [query, setQuery] = useState('');
  const [replyContent, setReplyContent] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);

  // Sair da tela efetiva já o que está na janela de desfazer (o hook também cobre fechar a aba).
  const flushRef = useRef(flushStaged);
  flushRef.current = flushStaged;
  useEffect(() => () => { flushRef.current(); }, []);

  // Relógio só enquanto houver decisão agendada (contagem do desfazer).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stagedDecisions.size === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [stagedDecisions.size]);

  const pendingTasks = useMemo(() => approvalTasks.filter(isPendingTask), [approvalTasks]);
  const stagedIds = useMemo(() => new Set(stagedDecisions.keys()), [stagedDecisions]);
  const awaiting = useMemo(() => conversationsAwaiting(approvalTasks, stagedIds), [approvalTasks, stagedIds]);
  const conversationLabelById = useMemo(() => new Map(conversations.map(c => [c.id, conversationTitle(c)])), [conversations]);

  const filters = availableFilters(conversations);
  const counts = filterCounts(conversations);
  const needsCount = conversations.filter(c => awaiting.has(c.id)).length;
  const listFilters: ListFilter[] = ['needs', ...filters];
  const effectiveFilter: ListFilter = filter && listFilters.includes(filter) ? filter : (needsCount > 0 ? 'needs' : 'all');
  const chipCount = (id: ListFilter) => (id === 'needs' ? needsCount : counts[id]);
  const visibleConversations = useMemo(() => {
    const base = filterConversations(conversations, effectiveFilter === 'needs' ? 'all' : effectiveFilter, query);
    const scoped = effectiveFilter === 'needs' ? base.filter(c => awaiting.has(c.id)) : base;
    return sortAwaitingFirst(scoped, awaiting);
  }, [conversations, effectiveFilter, query, awaiting]);

  const sendingReply = !!selectedConversationId && pending.has(actionKey('send', selectedConversationId));
  const paneVisible = selectedConversationId !== null || queueOpen;
  const conversationApprovals = selectedConversationId ? pendingApprovalsFor(approvalTasks, selectedConversationId) : [];

  useEffect(() => {
    setReplyContent('');
    clearActionError();
  }, [selectedConversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [detail?.messages.length, conversationApprovals.length]);

  // Ao abrir uma conversa ou a fila, o foco vai para o painel: assim Enter/Esc/R valem de imediato
  // (com o foco num botão, Enter continua sendo a ação nativa dele).
  useEffect(() => {
    if (paneVisible || isDesktop) paneRef.current?.focus({ preventScroll: true });
  }, [selectedConversationId, queueOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const isBusy = useCallback((id: string) => pending.has(actionKey('approve', id)) || pending.has(actionKey('reject', id)), [pending]);

  // Cartões visíveis agora (alvo dos atalhos): a conversa aberta ou, sem conversa, a fila.
  const visibleTasks: InboxApprovalTask[] = selectedConversationId
    ? conversationApprovals
    : (isDesktop || queueOpen) ? pendingTasks : [];
  const activeTask = pickActiveTask(visibleTasks, stagedDecisions, isBusy);
  const activeRef = useRef(activeTask);
  activeRef.current = activeTask;
  const actionsRef = useRef({ stageApprove, stageReject });
  actionsRef.current = { stageApprove, stageReject };

  // Atalhos: Enter aprova; Esc ou R rejeitam. Nunca durante digitação, com diálogo aberto ou sobre botão.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const task = activeRef.current;
      if (!task) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const action = shortcutFor(event);
      if (!action) return;
      event.preventDefault();
      if (action === 'approve') actionsRef.current.stageApprove(task.id);
      else actionsRef.current.stageReject(task.id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const stagedViewFor = (task: InboxApprovalTask): StagedView | null => {
    const d = stagedDecisions.get(task.id);
    return d ? { kind: d.kind, secondsLeft: Math.max(1, remainingSeconds(d, now)), windowMs: UNDO_WINDOW_MS } : null;
  };

  const renderApprovalCard = (task: InboxApprovalTask, withConversationLink: boolean) => (
    <ApprovalCard
      key={task.id}
      task={task}
      conversationLabel={conversationLabelById.get(task.conversationId) ?? null}
      busyAction={pending.has(actionKey('approve', task.id)) ? 'approve' : pending.has(actionKey('reject', task.id)) ? 'reject' : null}
      staged={stagedViewFor(task)}
      active={activeTask?.id === task.id}
      onApprove={() => stageApprove(task.id)}
      onReject={() => stageReject(task.id)}
      onUndo={() => undoDecision(task.id)}
      onOpenConversation={withConversationLink ? () => { setQueueOpen(false); onSelectConversation(task.conversationId); } : undefined}
    />
  );

  const handleSubmitReply = async () => {
    if (!selectedConversationId) return;
    const ok = await sendReply(selectedConversationId, replyContent);
    if (ok) setReplyContent('');
  };

  const goBack = () => {
    setQueueOpen(false);
    onSelectConversation(null);
  };

  const errors = (actionError || approvalsError) && (
    <div className="space-y-2 border-b border-line p-3">
      {actionError && <ErrorNotice message={actionError} onDismiss={clearActionError} />}
      {approvalsError && <ErrorNotice message={approvalsError} onRetry={() => { void refresh(); }} />}
    </div>
  );

  // ───────────── Coluna da lista ─────────────
  const listPane = (
    <section
      aria-label="Lista de conversas"
      className={`${paneVisible ? 'hidden lg:flex' : 'flex'} min-h-0 w-full flex-col border-line bg-bg lg:w-[360px] lg:shrink-0 lg:border-r`}
    >
      <header className="space-y-3 px-4 pb-3 pt-4">
        <div>
          <h1 className="text-[1.375rem] font-semibold tracking-tight text-fg">Conversas</h1>
          <p className="text-[0.8125rem] text-fg-2" aria-live="polite">
            {loadingApprovals
              ? 'Carregando…'
              : pendingApprovalCount > 0
                ? `${pendingApprovalCount} ${pendingApprovalCount === 1 ? 'aprovação aguarda você' : 'aprovações aguardam você'}`
                : 'Nada aguardando você'}
          </p>
        </div>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar cliente ou mensagem"
            aria-label="Buscar conversas"
            className="squircle h-11 w-full rounded-control border border-ctl bg-transparent pl-10 pr-3 text-[0.9375rem] text-fg placeholder:text-fg-3 focus:border-accent focus:shadow-focus focus:outline-none"
          />
        </div>
        <div role="group" aria-label="Filtrar conversas" className="flex flex-wrap gap-2">
          {listFilters.map(id => {
            const on = effectiveFilter === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(id)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[0.8125rem] font-medium transition-colors duration-[var(--duration-micro)] ${on ? 'border-fg bg-fg text-bg' : 'border-ctl text-fg-2 hover:text-fg'}`}
              >
                {FILTER_LABELS[id]}
                <span className={on ? 'text-bg/70' : 'text-fg-3'}>{chipCount(id)}</span>
              </button>
            );
          })}
        </div>
        {!isDesktop && pendingApprovalCount > 0 && (
          <button
            type="button"
            onClick={() => setQueueOpen(true)}
            className="squircle flex min-h-11 w-full items-center justify-between rounded-control border border-accent/40 px-4 text-[0.875rem] font-medium text-accent"
          >
            Ver fila de aprovações
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">{pendingApprovalCount}</span>
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto border-t border-line">
        {conversationsError && (
          <div className="p-3">
            <ErrorNotice message={conversationsError} onRetry={() => { void refresh(); }} />
          </div>
        )}
        {loadingConversations ? (
          <ConversationListSkeleton />
        ) : visibleConversations.length === 0 ? (
          <EmptyState
            icon={<MessageCircle className="h-8 w-8" />}
            title={conversations.length === 0 ? 'Nenhuma conversa ainda' : effectiveFilter === 'needs' ? 'Nada aguardando você' : 'Nenhuma conversa encontrada'}
            description={conversations.length === 0
              ? 'Quando um cliente escrever, a conversa aparece aqui.'
              : 'Ajuste a busca ou o filtro para ver outras conversas.'}
          />
        ) : (
          visibleConversations.map(c => (
            <ConversationItem
              key={c.id}
              contactName={c.contactName}
              contactPhone={c.contactPhone}
              lastMessage={c.lastMessage}
              lastMessageAt={c.lastMessageAt}
              mood={c.mood}
              priorityScore={c.priorityScore}
              unreadCount={c.unreadCount}
              awaitingYou={awaiting.has(c.id)}
              selected={c.id === selectedConversationId}
              onClick={() => { setQueueOpen(false); onSelectConversation(c.id); }}
            />
          ))
        )}
      </div>
    </section>
  );

  // ───────────── Painel: fila "Precisam de você" ─────────────
  const queuePane = (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <button type="button" onClick={goBack} aria-label="Voltar para conversas" className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-fg-2 hover:bg-surface-2 hover:text-fg lg:hidden">
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <div>
          <h2 className="text-[1.0625rem] font-semibold text-fg">Precisam de você</h2>
          <p className="text-[0.8125rem] text-fg-2">Revise o que a WIA preparou. Nada é registrado sem a sua decisão.</p>
        </div>
      </header>
      {errors}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-2xl space-y-4">
          {loadingApprovals ? (
            <>
              <ApprovalCardSkeleton />
              <ApprovalCardSkeleton />
            </>
          ) : pendingTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-8 w-8" />}
              title="Caixa zerada."
              description="Eu aviso quando chegar algo para você decidir."
            />
          ) : (
            pendingTasks.map(task => renderApprovalCard(task, true))
          )}
        </div>
      </div>
    </div>
  );

  // ───────────── Painel: conversa aberta ─────────────
  const threadPane = !selectedConversationId ? null : loadingDetail || (!detail && !detailError) ? (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={goBack} aria-label="Voltar para conversas" className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-fg-2 hover:bg-surface-2 lg:hidden">
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <div className="skeleton h-11 w-11 rounded-[28%]" />
        <div className="space-y-2"><div className="skeleton h-4 w-32 rounded-full" /><div className="skeleton h-3 w-24 rounded-full" /></div>
      </header>
      <ConversationDetailSkeleton />
    </div>
  ) : detail && detail.id === selectedConversationId ? (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={goBack} aria-label="Voltar para conversas" className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-fg-2 hover:bg-surface-2 hover:text-fg lg:hidden">
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <Avatar label={conversationTitle(detail)} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[1.0625rem] font-semibold text-fg">{conversationTitle(detail)}</h2>
          <p className="truncate text-[0.8125rem] text-fg-2">
            {formatPhoneBR(detail.contactPhone)}
            {detail.lastMessageAt && <span> · {formatRelativeTime(detail.lastMessageAt)}</span>}
          </p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <MoodRing mood={detail.mood} />
          <PriorityBadge score={detail.priorityScore} reason={detail.priorityReason} />
        </div>
      </header>

      {detailError && (
        <div className="border-b border-line p-3">
          <ErrorNotice message={detailError} onRetry={() => { void refresh(); }} />
        </div>
      )}
      {errors}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {detail.messages.length === 0 ? (
          <EmptyState title="Sem mensagens" description="Esta conversa ainda não tem mensagens." />
        ) : (
          detail.messages.map(msg => (
            <MessageBubble
              key={msg.id}
              content={msg.content}
              direction={msg.direction}
              sender={msg.senderRole}
              sender_name={msg.senderName ?? undefined}
              sent_at={msg.sentAt}
            />
          ))
        )}
        {conversationApprovals.length > 0 && (
          <div className="space-y-3 pt-3">
            <p className="text-center text-xs text-fg-3">
              A WIA preparou {conversationApprovals.length === 1 ? 'uma resposta' : `${conversationApprovals.length} respostas`} para você revisar
            </p>
            {conversationApprovals.map(task => renderApprovalCard(task, false))}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form
        className="border-t border-line bg-bg px-4 pb-3 pt-3"
        onSubmit={e => { e.preventDefault(); void handleSubmitReply(); }}
      >
        <label htmlFor="inbox-reply" className="sr-only">Mensagem para o contato</label>
        <div className="squircle flex items-end gap-2 rounded-panel border border-ctl p-2 focus-within:border-accent focus-within:shadow-focus">
          <textarea
            id="inbox-reply"
            value={replyContent}
            onChange={e => setReplyContent(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmitReply();
              }
            }}
            rows={1}
            maxLength={MAX_REPLY_LENGTH}
            disabled={sendingReply}
            placeholder="Responder ao cliente"
            className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-base text-fg placeholder:text-fg-3 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sendingReply || !replyContent.trim()}
            aria-busy={sendingReply}
            aria-label="Enviar resposta"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-3.5 text-[0.9375rem] font-semibold text-on-accent transition-[filter] hover:brightness-110 disabled:bg-surface-2 disabled:text-fg-3 sm:px-4"
          >
            <Send aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">{sendingReply ? 'Enviando…' : 'Enviar'}</span>
          </button>
        </div>
        <p className="mt-2 text-xs text-fg-3">
          Ctrl+Enter envia. Registrar a mensagem não a entrega ao WhatsApp: o envio ao canal ainda não é automático.
        </p>
      </form>
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3 lg:hidden">
        <button type="button" onClick={goBack} aria-label="Voltar para conversas" className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-fg-2 hover:bg-surface-2">
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
        {detailError
          ? <ErrorNotice message={detailError} onRetry={() => { void refresh(); }} />
          : <p className="text-fg-2">Conversa não encontrada.</p>}
      </div>
    </div>
  );

  return (
    <div
      data-surface="dark"
      className="flex h-[calc(100dvh-4.75rem-7rem)] min-h-[28rem] w-full bg-bg text-fg lg:h-dvh"
    >
      {listPane}
      <section
        key={selectedConversationId ?? (queueOpen ? 'queue' : 'none')}
        ref={paneRef}
        tabIndex={-1}
        aria-label={selectedConversationId ? 'Conversa' : 'Fila de aprovações'}
        className={`${paneVisible ? 'pane-in flex' : 'hidden lg:flex'} min-h-0 min-w-0 flex-1 flex-col bg-bg focus:outline-none`}
      >
        {selectedConversationId ? threadPane : queuePane}
      </section>
    </div>
  );
}

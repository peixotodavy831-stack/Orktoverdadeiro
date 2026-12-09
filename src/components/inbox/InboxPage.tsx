// ORKTO Inbox Page — painel operacional (conversas + aprovações).
// Dados vêm de um único hook (useInbox, instanciado no App) via prop `inbox`.
// Esta tela só renderiza e dispara ações; nenhuma chamada /api/orkto/* (simulação) existe aqui.
import React, { useEffect, useRef, useState } from 'react';
import {
  Inbox,
  Sparkles,
  ArrowLeft,
  Send,
  CheckCircle,
  MessageCircle,
  Search,
} from 'lucide-react';
import {
  MoodRing,
  PriorityBadge,
  MessageBubble,
  ConversationItem,
  ApprovalCard,
  EmptyState,
  ErrorNotice,
  ConversationListSkeleton,
} from './InboxComponents';
import type { InboxController } from '../../hooks/useInbox';
import {
  MAX_REPLY_LENGTH,
  type InboxApprovalTask,
} from '../../lib/inbox-api';
import {
  availableFilters,
  actionKey,
  conversationTitle,
  filterConversations,
  filterCounts,
  formatPhoneBR,
  formatRelativeTime,
  pendingApprovalsFor,
  type InboxFilter,
} from '../../lib/inbox-state';

const FILTER_LABELS: Record<InboxFilter, string> = {
  all: 'Todas',
  unread: 'Com mensagens novas',
  urgent: 'Urgentes (P≥30)',
  risk: 'Com risco',
};

interface InboxPageProps {
  inbox: InboxController;
  selectedConversationId: string | null;
  onSelectConversation: (id: string | null) => void;
}

export default function InboxPage({ inbox, selectedConversationId, onSelectConversation }: InboxPageProps) {
  const {
    conversations,
    approvalTasks,
    detail,
    pendingApprovalCount,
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
    approve,
    reject,
    sendReply,
  } = inbox;

  const [activeView, setActiveView] = useState<'inbox' | 'approvals'>('inbox');
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [query, setQuery] = useState('');
  const [replyContent, setReplyContent] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const pendingTasks = approvalTasks.filter(t => t.status === 'pending');
  const filters = availableFilters(conversations);
  const counts = filterCounts(conversations);
  const effectiveFilter = filters.includes(filter) ? filter : 'all';
  const visibleConversations = filterConversations(conversations, effectiveFilter, query);
  const conversationLabelById = new Map(conversations.map(c => [c.id, conversationTitle(c)]));

  const sendingReply = !!selectedConversationId && pending.has(actionKey('send', selectedConversationId));

  useEffect(() => {
    setReplyContent('');
    clearActionError();
  }, [selectedConversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [detail?.messages.length]);

  const busyActionFor = (task: InboxApprovalTask): 'approve' | 'reject' | null => {
    if (pending.has(actionKey('approve', task.id))) return 'approve';
    if (pending.has(actionKey('reject', task.id))) return 'reject';
    return null;
  };

  const renderApprovalCard = (task: InboxApprovalTask, withConversationLink: boolean) => (
    <ApprovalCard
      key={task.id}
      task={task}
      conversationLabel={conversationLabelById.get(task.conversationId) ?? null}
      busyAction={busyActionFor(task)}
      onApprove={() => { void approve(task.id); }}
      onReject={() => { void reject(task.id); }}
      onOpenConversation={withConversationLink ? () => { setActiveView('inbox'); onSelectConversation(task.conversationId); } : undefined}
    />
  );

  const handleSubmitReply = async () => {
    if (!selectedConversationId) return;
    const ok = await sendReply(selectedConversationId, replyContent);
    if (ok) setReplyContent('');
  };

  const conversationApprovals = selectedConversationId ? pendingApprovalsFor(approvalTasks, selectedConversationId) : [];

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex">
      {/* Sidebar - Navegação e filtros */}
      <div className="w-72 bg-zinc-900/50 border-r border-zinc-800 flex flex-col">
        <div className="p-4 border-b border-zinc-800">
          <h1 className="text-base font-bold text-white">Conversas</h1>
          <p className="text-xs text-zinc-500 mt-0.5" aria-live="polite">
            {loadingApprovals
              ? 'Carregando...'
              : pendingApprovalCount > 0
                ? `${pendingApprovalCount} ${pendingApprovalCount === 1 ? 'aprovação pendente' : 'aprovações pendentes'}`
                : 'Nenhuma aprovação pendente'}
          </p>
        </div>

        <div className="p-3 border-b border-zinc-800 flex">
          {([
            { id: 'inbox', label: 'Inbox', icon: Inbox, badge: 0 },
            { id: 'approvals', label: 'Aprovações', icon: Sparkles, badge: pendingApprovalCount },
          ] as const).map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`
                flex-1 flex flex-col items-center gap-1 py-2 px-3 rounded-lg transition-colors text-xs font-medium
                ${activeView === item.id
                  ? 'bg-[#FF9F1C]/10 text-[#FF9F1C] border border-[#FF9F1C]/20'
                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50'}
              `}
            >
              <item.icon size={16} />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  activeView === item.id ? 'bg-[#FF9F1C] text-black' : 'bg-zinc-700 text-zinc-400'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeView === 'inbox' && (
          <div className="p-3 border-b border-zinc-800">
            <div className="text-xs text-zinc-500 mb-2 font-medium">Filtros</div>
            <div className="space-y-1">
              {filters.map(id => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`
                    w-full flex items-center justify-between py-1.5 px-2 rounded-lg text-xs transition-colors
                    ${effectiveFilter === id
                      ? 'bg-[#FF9F1C]/10 text-[#FF9F1C] font-medium'
                      : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50'}
                  `}
                >
                  <span>{FILTER_LABELS[id]}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    effectiveFilter === id ? 'bg-[#FF9F1C]/20 text-[#FF9F1C]' : 'bg-zinc-800 text-zinc-500'
                  }`}>
                    {counts[id]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="p-3 border-t border-zinc-800 mt-auto">
          <p className="text-[11px] leading-snug text-zinc-500">
            Aprovar ou responder registra a mensagem na conversa. A entrega ao canal do contato (WhatsApp) depende da integração do canal, que ainda não confirma o envio.
          </p>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {(actionError || approvalsError) && (
          <div className="p-3 border-b border-zinc-800 space-y-2">
            {actionError && <ErrorNotice message={actionError} onDismiss={clearActionError} />}
            {approvalsError && <ErrorNotice message={approvalsError} onRetry={() => { void refresh(); }} />}
          </div>
        )}

        {activeView === 'inbox' && (
          <div className="flex-1 flex min-h-0">
            {/* Lista de conversas */}
            <div className="w-80 border-r border-zinc-800 flex flex-col bg-zinc-900/30">
              <div className="p-3 border-b border-zinc-800">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Buscar conversas..."
                    aria-label="Buscar conversas"
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#FF9F1C] focus:ring-1 focus:ring-[#FF9F1C]/50"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {conversationsError && (
                  <div className="p-3">
                    <ErrorNotice message={conversationsError} onRetry={() => { void refresh(); }} />
                  </div>
                )}
                {loadingConversations ? (
                  <ConversationListSkeleton />
                ) : visibleConversations.length === 0 ? (
                  <EmptyState
                    icon={<MessageCircle size={32} className="text-zinc-600" />}
                    title={conversations.length === 0 ? 'Sem conversas' : 'Nenhuma conversa encontrada'}
                    description={conversations.length === 0
                      ? 'Mensagens recebidas aparecerão aqui para você responder.'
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
                      selected={c.id === selectedConversationId}
                      onClick={() => onSelectConversation(c.id)}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Detalhe da conversa */}
            <div className="flex-1 flex flex-col min-w-0">
              {!selectedConversationId ? (
                <EmptyState
                  icon={<MessageCircle size={48} className="text-zinc-700" />}
                  title="Selecione uma conversa"
                  description="Clique em uma conversa na lista ao lado para visualizar o histórico e responder."
                />
              ) : loadingDetail || (!detail && !detailError) ? (
                <div className="flex-1 flex items-center justify-center" role="status" aria-label="Carregando conversa">
                  <div className="w-8 h-8 border-2 border-[#FF9F1C] border-t-transparent rounded-full animate-spin" />
                </div>
              ) : detail && detail.id === selectedConversationId ? (
                <>
                  <div className="p-4 border-b border-zinc-800 bg-zinc-900/30">
                    <button
                      type="button"
                      onClick={() => onSelectConversation(null)}
                      className="flex items-center gap-2 text-zinc-400 hover:text-zinc-200 mb-3 text-sm"
                    >
                      <ArrowLeft size={16} /> Voltar para inbox
                    </button>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#FF9F1C] to-black flex items-center justify-center text-black font-bold text-lg shrink-0">
                          {conversationTitle(detail).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || '?'}
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-white">{conversationTitle(detail)}</h2>
                          <p className="text-xs text-zinc-500 flex items-center gap-1">
                            {formatPhoneBR(detail.contactPhone)}
                            {detail.lastMessageAt && (
                              <>
                                <span className="text-zinc-600">•</span>
                                <span>{formatRelativeTime(detail.lastMessageAt)}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <MoodRing mood={detail.mood} />
                        <PriorityBadge score={detail.priorityScore} reason={detail.priorityReason} size="md" />
                      </div>
                    </div>
                  </div>

                  {detailError && (
                    <div className="p-3 border-b border-zinc-800">
                      <ErrorNotice message={detailError} onRetry={() => { void refresh(); }} />
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto p-4 space-y-1 bg-zinc-950">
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
                    <div ref={messagesEndRef} />
                  </div>

                  {conversationApprovals.length > 0 && (
                    <div className="p-3 border-t border-zinc-800 bg-zinc-900/40 space-y-2 max-h-72 overflow-y-auto">
                      <p className="text-xs font-medium text-amber-400">
                        {conversationApprovals.length === 1 ? '1 aprovação pendente nesta conversa' : `${conversationApprovals.length} aprovações pendentes nesta conversa`}
                      </p>
                      {conversationApprovals.map(task => renderApprovalCard(task, false))}
                    </div>
                  )}

                  <form
                    className="p-4 border-t border-zinc-800 bg-zinc-900/50"
                    onSubmit={e => { e.preventDefault(); void handleSubmitReply(); }}
                  >
                    <label htmlFor="inbox-reply" className="sr-only">Mensagem para o contato</label>
                    <div className="mx-auto flex max-w-2xl items-end gap-2">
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
                        rows={2}
                        maxLength={MAX_REPLY_LENGTH}
                        disabled={sendingReply}
                        placeholder="Escreva a resposta ao contato (Ctrl+Enter envia)"
                        className="flex-1 resize-none bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#FF9F1C] focus:ring-1 focus:ring-[#FF9F1C]/50 disabled:opacity-60"
                      />
                      <button
                        type="submit"
                        disabled={sendingReply || !replyContent.trim()}
                        aria-busy={sendingReply}
                        className="flex items-center gap-2 px-4 py-2 bg-[#FF9F1C] hover:bg-[#e68f1a] disabled:bg-zinc-700 disabled:text-zinc-500 text-black text-sm font-semibold rounded-lg transition-colors"
                      >
                        <Send size={14} /> {sendingReply ? 'Enviando...' : 'Enviar'}
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
                  {detailError
                    ? <ErrorNotice message={detailError} onRetry={() => { void refresh(); }} />
                    : <p className="text-zinc-500">Conversa não encontrada</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {activeView === 'approvals' && (
          <div className="flex-1 overflow-y-auto p-4">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles size={20} className="text-[#FF9F1C]" />
                Aprovações Pendentes
              </h2>
              <p className="text-sm text-zinc-500 mt-1">
                Revise a mensagem proposta, o motivo e a política aplicada antes de aprovar ou rejeitar.
              </p>
            </div>

            {loadingApprovals ? (
              <ConversationListSkeleton />
            ) : pendingTasks.length === 0 ? (
              <EmptyState
                icon={<CheckCircle size={32} className="text-green-500/50" />}
                title="Tudo alinhado!"
                description="Não há aprovações pendentes no momento."
              />
            ) : (
              <div className="grid gap-4">
                {pendingTasks.map(task => renderApprovalCard(task, true))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

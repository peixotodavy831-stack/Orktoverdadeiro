import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, BriefcaseBusiness, Check, Clock3, Inbox, Plus, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import type { Quote, SavedClient, UserProfile } from '../../types';
import { getProductErrorState, productApi } from '../api';
import type { DealView, InboxConversationView, ProductRequestState, WiaActionView } from '../types';
import { priorityLabel, BackendPending, ConfigurationRequired, EmptyState, ErrorState, LoadingState, Metric, PermissionState, StatusBadge } from '../ui/shared-states';
import TodayRadarPanel from './today-radar-panel';
import PulsoCounter from './pulso-counter';
import { buildTodayLists, type TodayListItem } from '../today-lists';
import { formatBRL } from '../../utils/format';
import { KpiCarousel, useIsMobileLayout, type KpiItem } from '../components/kpi-carousel';

interface TodayV2PageProps {
  user?: { displayName?: string | null } | null;
  userProfile: UserProfile | null;
  quotes: Quote[];
  clients: SavedClient[];
  accessToken: string | null;
  dataLoading: boolean;
  dataError?: string | null;
  onRetryAppData?: () => void;
  onOpenSettings?: () => void;
  onSelectQuote: (quoteId: string) => void;
  onCreateQuote: () => void;
  onOpenDeal: (dealId?: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onOpenWia: (message?: string) => void;
  onReviewWia?: (actionId: string) => void;
  onOpenBilling?: () => void;
}

interface FeedState<T> {
  status: ProductRequestState;
  data: T[];
  message?: string;
}

const blankFeed = <T,>(): FeedState<T> => ({ status: 'loading', data: [] });

function formatActionStatus(status: string) {
  if (status === 'awaiting_approval') return 'Aguardando aprovação';
  if (status === 'prepared') return 'Ação preparada';
  if (status === 'executed') return 'Executado';
  if (status === 'failed') return 'Falhou';
  if (status === 'rejected') return 'Rejeitado';
  return status.replaceAll('_', ' ');
}

function actionSummary(action: WiaActionView) {
  const draft = action.payload?.messageDraft;
  if (typeof draft === 'string' && draft.trim()) return draft.trim();
  return action.action_type.replaceAll('_', ' ');
}

function priorityReason(item: InboxConversationView) {
  if (Array.isArray(item.priority_reason)) return item.priority_reason.filter(Boolean).join(' · ');
  return item.priority_reason || 'Motivo não retornado pela fila da Inbox.';
}

export default function TodayV2Page({
  user,
  userProfile,
  quotes,
  clients,
  accessToken,
  dataLoading,
  dataError,
  onRetryAppData,
  onOpenSettings,
  onSelectQuote,
  onCreateQuote,
  onOpenDeal,
  onOpenConversation,
  onOpenWia,
  onReviewWia,
  onOpenBilling,
}: TodayV2PageProps) {
  const [inbox, setInbox] = useState<FeedState<InboxConversationView>>(blankFeed);
  const [deals, setDeals] = useState<FeedState<DealView>>(blankFeed);
  const [wia, setWia] = useState<FeedState<WiaActionView>>(blankFeed);
  const [retryVersion, setRetryVersion] = useState(0);
  const [wiaMessage, setWiaMessage] = useState('');

  const loadInbox = useCallback(async () => {
    setInbox({ status: 'loading', data: [] });
    try {
      const result = await productApi<{ data: InboxConversationView[] }>('/api/priority/inbox', accessToken);
      setInbox({ status: 'success', data: Array.isArray(result.data) ? result.data : [] });
    } catch (error) {
      setInbox({ status: getProductErrorState(error), data: [], message: error instanceof Error ? error.message : 'A fila de atenção não pôde ser carregada.' });
    }
  }, [accessToken]);

  const loadDeals = useCallback(async () => {
    setDeals({ status: 'loading', data: [] });
    try {
      const result = await productApi<{ data: DealView[] }>('/api/deals', accessToken);
      setDeals({ status: 'success', data: Array.isArray(result.data) ? result.data : [] });
    } catch (error) {
      setDeals({ status: getProductErrorState(error), data: [], message: error instanceof Error ? error.message : 'Os negócios não puderam ser carregados.' });
    }
  }, [accessToken]);

  const loadWia = useCallback(async () => {
    setWia({ status: 'loading', data: [] });
    try {
      const statuses = ['awaiting_approval', 'prepared', 'executed', 'failed'];
      const results = await Promise.all(statuses.map(status => productApi<{ data: WiaActionView[] }>(`/api/wia/actions?status=${status}`, accessToken)));
      const actions = results.flatMap(result => Array.isArray(result.data) ? result.data : []).sort((left, right) => Date.parse(right.created_at || '') - Date.parse(left.created_at || ''));
      setWia({ status: 'success', data: actions });
    } catch (error) {
      setWia({ status: getProductErrorState(error), data: [], message: error instanceof Error ? error.message : 'A atividade da WIA não pôde ser carregada.' });
    }
  }, [accessToken]);

  useEffect(() => { void loadInbox(); void loadDeals(); void loadWia(); }, [loadInbox, loadDeals, loadWia, retryVersion]);

  const todayLists = useMemo(() => buildTodayLists(quotes), [quotes]);
  const pendingQuotes = useMemo(() => quotes.filter(quote => quote.status === 'pending'), [quotes]);
  const attentionConversations = useMemo(() => inbox.data.filter(item => {
    const priority = String(item.priority || '').toLowerCase();
    return Number(item.unread_count || 0) > 0 || priority === 'urgent' || priority === 'high';
  }), [inbox.data]);
  const riskDeals = useMemo(() => deals.data.filter(deal =>
    deal.status === 'open' && deal.risk?.recommended_action && deal.risk.recommended_action !== 'continue_normally'
  ), [deals.data]);
  const approvalActions = useMemo(() => wia.data.filter(action => action.status === 'awaiting_approval'), [wia.data]);
  const attentionCountReady = !dataLoading && !dataError && inbox.status === 'success' && deals.status === 'success' && wia.status === 'success';
  const savedName = userProfile?.displayName?.trim();
  const emailAlias = userProfile?.email?.split('@')[0];
  const preferredName = savedName && savedName !== emailAlias && !savedName.includes('@') ? savedName : undefined;
  const displayName = (preferredName || user?.displayName?.trim())?.split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const dateLabel = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  const isMobile = useIsMobileLayout();
  const metricItems: KpiItem[] = [
    { id: 'conversations', label: 'Conversas prioritárias', value: inbox.status === 'success' ? attentionConversations.length : '—', note: inbox.status === 'success' ? 'Na fila consultada' : 'Aguardando a Inbox', icon: <Inbox size={18} /> },
    { id: 'deals', label: 'Negócios abertos', value: deals.status === 'success' ? deals.data.filter(deal => deal.status === 'open').length : '—', note: deals.status === 'success' ? 'Negócios carregados' : 'Aguardando negócios', icon: <BriefcaseBusiness size={18} /> },
    { id: 'quotes', label: 'Propostas pendentes', value: dataLoading || dataError ? '—' : pendingQuotes.length, note: dataError ? 'Dados indisponíveis' : 'Acompanhe o retorno', icon: <Clock3 size={18} /> },
    { id: 'approvals', label: 'Ações para revisar', value: wia.status === 'success' ? approvalActions.length : '—', note: wia.status === 'success' ? 'Na lista carregada' : 'Aguardando a WIA', icon: <ShieldCheck size={18} /> },
  ];

  const handleRetryAll = () => {
    setRetryVersion(version => version + 1);
    onRetryAppData?.();
  };

  return (
    <div className="orkto-product orkto-today orkto-today-glass mx-auto min-h-full w-full max-w-[1600px] px-4 py-5 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:pb-8">
      <div className="today-hero-grid">
        <header className="today-intro">
          <div className="today-date-row"><p className="today-date">{dateLabel}</p><button type="button" disabled={dataLoading || inbox.status === 'loading' || deals.status === 'loading' || wia.status === 'loading'} onClick={handleRetryAll} aria-label="Atualizar Hoje" className="today-refresh disabled:cursor-not-allowed disabled:opacity-50"><RefreshCw size={15} className={dataLoading || inbox.status === 'loading' || deals.status === 'loading' || wia.status === 'loading' ? 'animate-spin' : ''} aria-hidden="true" /><span>Atualizar</span></button></div>
          <h1>Hoje, sua operação <span>em foco.</span></h1>
          <h2>{displayName ? `${greeting}, ${displayName}` : greeting}</h2>
          <p className="today-intro-description">Veja o que precisa de atenção e escolha o próximo passo.</p>
          <div className="today-intro-actions"><button type="button" onClick={onCreateQuote} className="today-primary-action"><Plus size={16} aria-hidden="true" />Criar proposta</button><button type="button" onClick={() => onOpenDeal()} className="orkto-text-action">Ver negócios <ArrowRight size={15} aria-hidden="true" /></button></div>
          <PulsoCounter accessToken={accessToken} onOpenBilling={onOpenBilling} refreshKey={retryVersion} />
        </header>
        <aside className="today-wia-command today-glass-panel" aria-labelledby="today-command-title">
          <div className="today-command-heading"><h2 id="today-command-title">Central de comando WIA</h2><ArrowRight size={17} aria-hidden="true" /></div>
          <p>Conte o que precisa organizar. Revise a resposta antes de agir.</p>
          <form className="today-wia-composer" onSubmit={event => { event.preventDefault(); onOpenWia(wiaMessage.trim() || undefined); }}>
            <label htmlFor="today-wia-message" className="sr-only">O que você precisa da WIA?</label>
            <textarea id="today-wia-message" maxLength={4000} rows={2} value={wiaMessage} onChange={event => setWiaMessage(event.target.value)} placeholder="Ex.: Quais propostas estão pendentes?" className="orkto-product-control" />
            <button type="submit" className="today-command-action">{wiaMessage.trim() ? 'Continuar na WIA' : 'Abrir WIA'} <ArrowRight size={16} /></button>
          </form>
          <p className="today-command-disclaimer">Seu pedido abre para revisão. Nenhum registro é criado aqui.</p>
        </aside>
        {isMobile ? <KpiCarousel label="Resumo da operação" items={metricItems} /> : <section className="today-metrics" aria-label="Resumo da operação">
          {metricItems.map(item => <div key={item.id} className="today-metric today-glass-panel"><Metric label={item.label} value={item.value} note={item.note} icon={item.icon} /></div>)}
        </section>}
      </div>
      <section aria-labelledby="today-lists-title" className="today-glass-panel mt-5 space-y-3 p-4 sm:p-5">
        <div><h2 id="today-lists-title" className="today-section-title">O que mexe no seu dinheiro hoje</h2><p className="mt-1 text-xs orkto-product-muted">Calculado a partir dos seus orçamentos. Nada é enviado ou cobrado daqui.</p></div>
        {dataLoading ? <LoadingState rows={3} label="Carregando seus orçamentos" /> : dataError ? <ErrorState title="Os orçamentos não foram carregados" message={dataError} onRetry={onRetryAppData} /> : <div className="grid gap-3 md:grid-cols-3">
          <TodayList id="today-collect" title="Quem pagar" hint="Aprovados nos últimos 30 dias. Combine o pagamento." empty="Nenhum orçamento aprovado nos últimos 30 dias." items={todayLists.toCollect} detail={item => item.days === 0 ? 'aprovado hoje' : `aprovado há ${item.days} dia${item.days === 1 ? '' : 's'}`} action="Abrir" onSelect={onSelectQuote} />
          <TodayList id="today-follow-up" title="Quem responder" hint="Enviados há 2 dias ou mais, sem resposta. Vale um lembrete." empty="Nenhum orçamento parado esperando resposta." items={todayLists.toFollowUp} detail={item => `enviado há ${item.days} dias`} action="Abrir" onSelect={onSelectQuote} />
          <TodayList id="today-remind" title="Quem lembrar" hint="Serviço aprovado há 6 meses ou mais, sem orçamento novo. Hora de oferecer a próxima limpeza." empty="Ninguém para lembrar ainda. Aparece aqui 6 meses depois de cada serviço." items={todayLists.toRemind} detail={item => `último serviço há ${Math.floor(item.days / 30)} meses`} action="Abrir" onSelect={onSelectQuote} />
        </div>}
      </section>
      <details className="today-more-signals mt-5">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-sm font-semibold orkto-product-muted">Mais sinais da operação <ArrowRight size={14} aria-hidden="true" /></summary>
      <TodayRadarPanel accessToken={accessToken} refreshKey={retryVersion} onSelectQuote={onSelectQuote} onOpenConversation={onOpenConversation} onOpenDeal={onOpenDeal} onOpenWia={onOpenWia} />
      <div className="today-operation-grid">

      <section aria-labelledby="today-attention-title" className="today-glass-panel today-attention-panel space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div><h2 id="today-attention-title" className="today-section-title">Precisa de você</h2></div>
          {attentionCountReady && <span className="text-xs orkto-product-muted">{attentionConversations.length + riskDeals.length + pendingQuotes.length + approvalActions.length} itens identificados</span>}
        </div>

        {inbox.status === 'loading' || deals.status === 'loading' || dataLoading ? <LoadingState rows={3} label="Carregando itens que precisam de atenção" /> : null}
        {dataError && <ErrorState title="Os dados operacionais não foram carregados" message={dataError} onRetry={onRetryAppData} />}
        {inbox.status === 'error' || inbox.status === 'offline' ? <ErrorState title="A fila da Inbox não carregou" message={inbox.message || 'Não foi possível confirmar as conversas prioritárias.'} onRetry={() => void loadInbox()} /> : null}
        {inbox.status === 'permission_denied' && <PermissionState message="A fila de conversas exige acesso ao workspace. Nenhum conteúdo da Inbox foi exibido." />}
        {inbox.status === 'configuration_required' && <ConfigurationRequired title="Inbox precisa de configuração" message={inbox.message || 'Verifique a configuração do canal para carregar as conversas.'} action={onOpenSettings && <button type="button" onClick={onOpenSettings} className="orkto-product-control min-h-11 rounded-lg px-3 text-xs font-semibold">Abrir configurações</button>} />}
        {inbox.status === 'backend_pending' && <BackendPending title="Fila da Inbox pendente neste ambiente" message="O contrato necessário para carregar a fila não está disponível aqui." />}
        {deals.status === 'error' || deals.status === 'offline' ? <ErrorState title="Os sinais de negócios não carregaram" message={deals.message || 'Não foi possível consultar negócios e avaliações de risco.'} onRetry={() => void loadDeals()} /> : null}
        {deals.status === 'permission_denied' && <PermissionState message="A lista de negócios exige acesso ao workspace. Nenhum negócio foi exibido." />}
        {deals.status === 'configuration_required' && <ConfigurationRequired title="Negócios precisam de configuração" message={deals.message || 'A configuração necessária para consultar negócios está ausente.'} action={onOpenSettings && <button type="button" onClick={onOpenSettings} className="orkto-product-control min-h-11 rounded-lg px-3 text-xs font-semibold">Abrir configurações</button>} />}
        {deals.status === 'backend_pending' && <BackendPending title="Consulta de negócios pendente neste ambiente" message="A lista de negócios ainda não está disponível neste ambiente." />}
        {wia.status === 'error' || wia.status === 'offline' ? <ErrorState title="As ações da WIA não carregaram" message={wia.message || 'Não foi possível consultar as aprovações pendentes da WIA.'} onRetry={() => void loadWia()} /> : null}

        {!dataLoading && !dataError && inbox.status === 'success' && deals.status === 'success' && wia.status === 'success' && attentionConversations.length === 0 && riskDeals.length === 0 && pendingQuotes.length === 0 && approvalActions.length === 0 && <EmptyState title="Nada parado por aqui" description="Nenhuma pendência nas conversas, negócios, propostas e ações consultadas. Aproveite para dar o próximo passo comercial." icon={<Check size={18} />} action={<button type="button" onClick={onCreateQuote} className="orkto-text-action">Criar uma proposta <ArrowRight size={15} aria-hidden="true" /></button>} />}

        <div className="today-attention-list divide-y orkto-product-border">
          {approvalActions.slice(0, 3).map(action => <article key={action.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg orkto-product-surface-muted" style={{ color: 'var(--orkto-brand-text)' }}><Sparkles size={17} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Ação da WIA aguarda aprovação</h3><StatusBadge tone="attention">Aguardando aprovação</StatusBadge></div><p className="mt-1 line-clamp-2 text-[13px] leading-5 orkto-product-muted">{actionSummary(action)}</p><p className="mt-1 text-[11px] orkto-product-subtle">{action.created_at ? new Date(action.created_at).toLocaleString('pt-BR') : 'Data não retornada'}</p></div></div>
            <button type="button" onClick={() => onReviewWia ? onReviewWia(action.id) : onOpenWia()} className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg px-3 text-xs font-semibold sm:self-auto" style={{ color: 'var(--orkto-brand-text)' }}>Revisar ação <ArrowRight size={15} /></button>
          </article>)}
          {attentionConversations.slice(0, Math.max(0, 5 - Math.min(approvalActions.length, 3))).map(item => <article key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg orkto-product-surface-muted orkto-product-muted"><Inbox size={17} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-sm font-semibold">{item.contact_name || 'Conversa sem nome'}</h3>{Number(item.unread_count || 0) > 0 && <StatusBadge tone="info">{item.unread_count} não lida{Number(item.unread_count) === 1 ? '' : 's'}</StatusBadge>}{item.priority && <StatusBadge tone={['urgent', 'high'].includes(String(item.priority).toLowerCase()) ? 'critical' : 'neutral'}>Prioridade {priorityLabel(item.priority)}</StatusBadge>}</div><p className="mt-1 line-clamp-1 text-[13px] orkto-product-muted">{item.last_message || priorityReason(item)}</p><p className="mt-1 text-[11px] orkto-product-subtle">{item.last_message_at ? new Date(item.last_message_at).toLocaleString('pt-BR') : 'Horário não retornado'}{item.source_channel ? ` · ${item.source_channel}` : ''}</p></div></div>
            <button type="button" onClick={() => onOpenConversation(item.id)} className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg px-3 text-xs font-semibold sm:self-auto" style={{ color: 'var(--orkto-brand-text)' }}>Abrir conversa <ArrowRight size={15} /></button>
          </article>)}
          {riskDeals.slice(0, 3).map(deal => {
            const reasons = (deal.risk?.reasons || []).filter(Boolean).slice(0, 2);
            const recommendation = deal.risk?.recommended_action === 'pause_contact'
              ? 'A recomendação do servidor é pausar o contato.'
              : 'A recomendação do servidor é revisar com uma pessoa.';
            return <article key={deal.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg orkto-product-surface-muted" style={{ color: 'var(--orkto-critical)' }}><AlertTriangle size={17} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-sm font-semibold">{deal.title}</h3><StatusBadge tone="critical">Avaliação de risco</StatusBadge></div><p className="mt-1 text-[13px] leading-5 orkto-product-muted">{recommendation}{reasons.length ? ` Motivos: ${reasons.join(' · ')}` : ' O servidor não retornou os motivos.'}</p><p className="mt-1 text-[11px] orkto-product-subtle">Pontuação registrada: {deal.risk?.score}{deal.risk?.confidence != null ? ` · confiança ${Math.round(deal.risk.confidence * 100)}%` : ''}{deal.risk?.assessed_at ? ` · avaliado ${new Date(deal.risk.assessed_at).toLocaleString('pt-BR')}` : ''}</p></div></div>
              <button type="button" onClick={() => onOpenDeal(deal.id)} className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg px-3 text-xs font-semibold sm:self-auto" style={{ color: 'var(--orkto-brand-text)' }}>Revisar negócio <ArrowRight size={15} /></button>
            </article>;
          })}
          {pendingQuotes.slice(0, 3).map(quote => <article key={quote.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg orkto-product-surface-muted orkto-product-muted"><Clock3 size={17} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-sm font-semibold">Proposta pendente de acompanhamento</h3><StatusBadge tone="attention">Pendente</StatusBadge></div><p className="mt-1 text-[13px] orkto-product-muted">{quote.clientName || 'Cliente sem nome'} · #{quote.quoteNumber}</p></div></div>
            <button type="button" onClick={() => onSelectQuote(quote.id)} className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg px-3 text-xs font-semibold sm:self-auto" style={{ color: 'var(--orkto-brand-text)' }}>Abrir proposta <ArrowRight size={15} /></button>
          </article>)}
        </div>
      </section>

      <section aria-labelledby="today-wia-title" className="today-glass-panel today-activity-panel space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="today-wia-title" className="today-section-title">Atividade da WIA</h2><p className="mt-1 text-xs orkto-product-muted">Ações registradas no seu workspace</p></div><button type="button" onClick={() => onOpenWia()} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-semibold" style={{ color: 'var(--orkto-brand-text)' }}>Abrir workspace <ArrowRight size={14} /></button></div>
        {wia.status === 'loading' && <LoadingState rows={2} label="Carregando ações persistidas da WIA" />}
        {(wia.status === 'error' || wia.status === 'offline') && <ErrorState title="A atividade da WIA não carregou" message={wia.message || 'Não foi possível confirmar ações recentes.'} onRetry={() => void loadWia()} />}
        {wia.status === 'permission_denied' && <PermissionState message="A atividade da WIA exige acesso autorizado. Nenhuma execução foi exibida." />}
        {wia.status === 'configuration_required' && <ConfigurationRequired title="WIA precisa de configuração" message={wia.message || 'A configuração necessária para consultar esta atividade está ausente.'} action={onOpenSettings && <button type="button" onClick={onOpenSettings} className="orkto-product-control min-h-11 rounded-lg px-3 text-xs font-semibold">Abrir configurações</button>} />}
        {wia.status === 'backend_pending' && <BackendPending title="Atividade da WIA pendente neste ambiente" message="A consulta de ações persistidas não está disponível aqui." />}
        {wia.status === 'success' && wia.data.length === 0 && <EmptyState title="Nenhuma ação recente registrada" description="Consulte a WIA sobre sua operação. As ações registradas aparecerão aqui, com o resultado de cada etapa." icon={<Sparkles size={18} />} action={<button type="button" onClick={() => onOpenWia()} className="orkto-text-action">Consultar WIA <ArrowRight size={15} aria-hidden="true" /></button>} />}
        {wia.status === 'success' && wia.data.length > 0 && <ol className="today-activity-list divide-y orkto-product-border">
          {wia.data.slice(0, 4).map(action => <li key={action.id} className="flex items-start gap-3 p-4"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: action.status === 'executed' ? 'var(--orkto-success)' : action.status === 'failed' ? 'var(--orkto-critical)' : 'var(--orkto-brand)' }} aria-hidden="true" /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-medium">{actionSummary(action)}</h3><StatusBadge tone={action.status === 'executed' ? 'success' : action.status === 'failed' ? 'critical' : 'attention'}>{formatActionStatus(action.status)}</StatusBadge></div><p className="mt-1 text-[11px] orkto-product-subtle">{action.created_at ? new Date(action.created_at).toLocaleString('pt-BR') : 'Data não retornada'}{action.rationale ? ` · ${action.rationale}` : ''}</p></div></li>)}
        </ol>}
      </section>

      </div>
      </details>

      <section aria-labelledby="today-work-title" className="today-glass-panel today-operation-footer">
        <div><h2 id="today-work-title" className="today-section-title">Sua operação, a um passo</h2><p className="mt-1 text-xs orkto-product-muted">{dataLoading || dataError ? 'Clientes: aguardando dados do workspace.' : `${clients.length} cliente${clients.length === 1 ? '' : 's'} no workspace`}</p></div>
        <div className="today-footer-actions">
          <button type="button" onClick={() => onOpenDeal()} className="today-secondary-action">Ver negócios <ArrowRight size={14} /></button>
          <button type="button" onClick={onCreateQuote} className="today-primary-action">Criar proposta <ArrowRight size={14} /></button>
        </div>
      </section>
    </div>
  );
}

function TodayList({ id, title, hint, empty, items, detail, action, onSelect }: { id: string; title: string; hint: string; empty: string; items: TodayListItem[]; detail: (item: TodayListItem) => string; action: string; onSelect: (quoteId: string) => void }) {
  return <section aria-labelledby={`${id}-title`} className="rounded-xl border p-3 orkto-product-border">
    <div className="flex items-baseline justify-between gap-2"><h3 id={`${id}-title`} className="text-sm font-semibold">{title}</h3><span className="text-xs orkto-product-muted">{items.length}</span></div>
    <p className="mt-1 text-[11px] leading-4 orkto-product-subtle">{hint}</p>
    {items.length === 0 ? <p className="mt-3 text-xs orkto-product-muted">{empty}</p> : <ul className="mt-2 divide-y orkto-product-border">
      {items.slice(0, 5).map(item => <li key={item.quote.id} className="flex items-center justify-between gap-2 py-2">
        <div className="min-w-0"><p className="truncate text-[13px] font-medium">{item.quote.clientName || 'Cliente sem nome'}</p><p className="text-[11px] orkto-product-subtle">{formatBRL(item.quote.total || 0)} · {detail(item)}</p></div>
        <button type="button" onClick={() => onSelect(item.quote.id)} aria-label={`${action} orçamento de ${item.quote.clientName || 'cliente sem nome'}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold" style={{ color: 'var(--orkto-brand-text)' }}>{action} <ArrowRight size={14} aria-hidden="true" /></button>
      </li>)}
    </ul>}
    {items.length > 5 && <p className="mt-1 text-[11px] orkto-product-subtle">E mais {items.length - 5} em Orçamentos.</p>}
  </section>;
}

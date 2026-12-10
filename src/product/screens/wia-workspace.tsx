import { PromptInput } from '../../components/ui/wia-prompt-input';
import { ProposalRecoveryRequest } from './proposal-recovery-request';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ClipboardList, History, LoaderCircle, LockKeyhole, Plus, RefreshCw, Settings2, ShieldCheck, X } from 'lucide-react';
import { getProductErrorState, productApi } from '../api';
import type { ProductRequestState, WiaActionView } from '../types';
import { BackendPending, ConfigurationRequired, EmptyState, ErrorState, LoadingState, PermissionState, StatusBadge } from '../ui/shared-states';

import WiaRuntimeStatus from './wia-runtime-status';
import { WiaPlanPreview } from './operation-previews';
import { useWiaChat } from './wia-chat-history';
import WiaConversation from './wia-conversation';
import { wiaTranscript, type WiaChatTurn, type WiaSaleDraft } from '../adapters/wia-transcript';
import { loadWiaActions } from '../adapters/wia-actions';

type WiaPhase = 'CONSULTING' | 'ANALYZING' | 'PREPARING_ACTION' | 'WAITING_APPROVAL' | 'EXECUTING' | 'EXECUTED' | 'FAILED' | 'ANALYSIS_READY';

interface WiaDecision {
  action: string;
  messageDraft?: string | null;
  reasonCode?: string | null;
  sourceIds?: string[];
  requiresApproval?: boolean;
  confidenceSignal?: string | null;
}

interface WiaRouteResult {
  salesDraft?:WiaSaleDraft;
  success: boolean;
  chatPersistence?: string;
  agent?: string;
  traceId?: string;
  runId?: string;
  serviceRunId?: string;
  decision: WiaDecision;
  usage?: { provider?: string; model?: string; taskType?: string };
  toolExecutions?: Array<{ toolName: string; status: string; sourceIds?: string[]; error?: { code?: string } }>;
}

interface WiaActionsState {
  status: ProductRequestState;
  actions: WiaActionView[];
  message?: string;
}

const phaseLabels: Record<WiaPhase, string> = {
  CONSULTING: 'Consultando…',
  ANALYZING: 'Analisando…',
  PREPARING_ACTION: 'Preparando ação…',
  WAITING_APPROVAL: 'Aguardando aprovação…',
  EXECUTING: 'Executando…',
  EXECUTED: 'Executado',
  FAILED: 'Falhou',
  ANALYSIS_READY: 'Análise disponível',
};

function actionExpired(action: WiaActionView) {
  return Boolean(action.approval_expires_at && Date.parse(action.approval_expires_at) <= Date.now());
}

function actionTitle(action: WiaActionView) {
  if(action.action_type==='request_approval'&&action.payload?.channel==='whatsapp')return 'Revisar resposta do WhatsApp';
  if(action.action_type==='request_approval')return 'Revisar ação preparada pela WIA';
  if(action.action_type==='send_proposal_followup')return 'Revisar follow-up da proposta';
  return action.action_type.replaceAll('_', ' ');
}

function actionIsWhatsAppReply(action:WiaActionView){
  return action.action_type==='request_approval'&&action.payload?.channel==='whatsapp';
}

function actionStatusLabel(status: string) {
  const labels: Record<string, string> = {
    awaiting_approval: 'Aguardando aprovação',
    prepared: 'Preparada',
    executed: 'Executada',
    failed: 'Falhou',
    rejected: 'Rejeitada',
  };
  return labels[status] || 'Status não reconhecido';
}

function actionPayloadText(action: WiaActionView) {
  const value = action.payload?.messageDraft;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function externalDeliveryLabel(value: unknown) {
  if (value === 'CONFIGURATION_REQUIRED') return 'A tarefa interna foi criada; a entrega externa exige configuração de canal.';
  if (value === 'not_sent_channel_not_configured') return 'A tarefa interna foi criada; nenhuma mensagem externa foi enviada porque o canal não está configurado.';
  if (value === 'sent') return 'O servidor confirmou o envio externo.';
  if (typeof value === 'string' && value) return `Entrega externa: ${value.replaceAll('_', ' ')}.`;
  return null;
}

export default function WiaWorkspace({ accessToken, initialMessage = '', initialActionId, onInitialActionOpened, onOpenSettings, onOpenConversation }: { accessToken: string | null; initialMessage?: string; initialActionId?: string | null; onInitialActionOpened?: () => void; onOpenSettings: () => void; onOpenConversation?: (conversationId:string,draft:string,actionId:string)=>void }) {
  const [section, setSection] = useState<'request' | 'approvals' | 'history'>(initialActionId ? 'approvals' : 'request');
  const [prompt, setPrompt] = useState(initialMessage);
  const [panel,setPanel]=useState<'conversations'|'options'|null>(null);
  const [lastTurn,setLastTurn]=useState<(WiaChatTurn&{scope:string|null})|null>(null);
  const [phase, setPhase] = useState<WiaPhase | null>(null);
  const [routeResult, setRouteResult] = useState<WiaRouteResult | null>(null);
  const [requestError, setRequestError] = useState<{ status: ProductRequestState; message: string; retry?: () => void } | null>(null);
  const [actionsState, setActionsState] = useState<WiaActionsState>({ status: 'loading', actions: [] });
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ action: WiaActionView; externalDelivery?: string | null } | null>(null);
  const actionRequest = useRef<AbortController | null>(null);
  const chat = useWiaChat(accessToken);
  const promptInFlight = useRef(false);
  const executionScope = useRef(accessToken);
  executionScope.current = accessToken;
  useEffect(()=>{setRouteResult(null);setLastTurn(null);setPhase(null);setRequestError(null);setActionNotice(null);},[accessToken]);
  const clearAnswer = () => { setRouteResult(null);setLastTurn(null);setPhase(null);setRequestError(null);setPrompt(''); };

  const loadActions = useCallback(async () => {
    actionRequest.current?.abort();
    const request = new AbortController();
    actionRequest.current = request;
    setActionsState({ status: 'loading', actions: [] });
    try {
      const actions = await loadWiaActions(section, accessToken, request.signal);
      if (request.signal.aborted) return;
      setActionsState({ status: 'success', actions });
    } catch (error) {
      if (request.signal.aborted) return;
      setActionsState({ status: getProductErrorState(error), actions: [], message: error instanceof Error ? error.message : 'Não foi possível carregar as ações registradas.' });
    }
  }, [accessToken, section]);

  useEffect(() => { void loadActions(); return () => actionRequest.current?.abort(); }, [loadActions]);

  useEffect(() => {
    if (!initialActionId || actionsState.status !== 'success') return;
    const target = document.getElementById(`wia-approval-${initialActionId}`);
    if (target) { target.focus(); target.scrollIntoView({ block: 'nearest' }); onInitialActionOpened?.(); }
  }, [initialActionId, actionsState, onInitialActionOpened]);

  const submitPrompt = async (rawMessage: string, retryKey?:string) => {
    const message = rawMessage.trim();
    if (!message || promptInFlight.current || chat.loading || phase === 'EXECUTING') return;
    promptInFlight.current = true;
    const requestKey = retryKey || crypto.randomUUID();
    const selectedSession=chat.sessionId;
    const sentAt=new Date().toISOString();
    setLastTurn({sessionId:selectedSession,question:message,sentAt,scope:accessToken});
    setPrompt(current=>current.trim()===message?'':current);
    setPhase('CONSULTING');
    setRequestError(null);
    setRouteResult(null);
    setActionNotice(null);
    try {
      const result = await productApi<WiaRouteResult>('/api/wia/route-agent', accessToken, { method: 'POST', headers:{'x-idempotency-key':requestKey}, body: JSON.stringify({ message,sessionId:selectedSession }),signal:AbortSignal.timeout(55_000) });
      if (executionScope.current !== accessToken) return;
      if (result.chatPersistence !== 'persisted') throw new Error('O servidor não confirmou o histórico salvo. Confira a conversa antes de repetir.');
      setRouteResult(result);
      setLastTurn({sessionId:selectedSession,question:message,sentAt,scope:accessToken,
        runId:result.serviceRunId||result.runId,reply:result.decision.messageDraft,
        sourceIds:result.decision.sourceIds,provider:result.usage?.provider,model:result.usage?.model,salesDraft:result.salesDraft});
      await Promise.all([loadActions(),chat.refresh(selectedSession)]);
      if (executionScope.current !== accessToken) return;
      if (result.decision?.requiresApproval) setPhase('WAITING_APPROVAL');
      else setPhase('ANALYSIS_READY');
    } catch (error) {
      if (executionScope.current !== accessToken) return;
      setPhase('FAILED');
      setLastTurn(null);
      setPrompt(current=>current||message);
      void chat.refresh(selectedSession);
      setRequestError({ status: getProductErrorState(error), message: error instanceof Error ? error.message : 'A WIA não conseguiu preparar a análise.', retry: () => { void submitPrompt(message,requestKey); } });
    } finally { promptInFlight.current = false; }
  };


  const decide = async (action: WiaActionView, decision: 'approve' | 'reject') => {
    setBusyAction(action.id);
    setActionNotice(null);
    setRequestError(null);
    if (decision === 'approve') setPhase('EXECUTING');
    try {
      const path = `/api/wia/actions/${encodeURIComponent(action.id)}/${decision}`;
      const result = await productApi<{ data: WiaActionView; externalDelivery?: string }>(path, accessToken, {
        method: 'POST',
        body: JSON.stringify(decision === 'approve' ? { confirm: true } : { reason: '' }),
      });
      if (decision === 'approve') {
        setPhase('EXECUTED');
        setActionNotice({ action: result.data, externalDelivery: result.externalDelivery || (result.data.result?.externalDelivery as string | undefined) });
      } else {
        setPhase('ANALYSIS_READY');
        setActionNotice({ action: result.data });
      }
      setRouteResult(null);
      await loadActions();
    } catch (error) {
      setPhase('FAILED');
      setRequestError({ status: getProductErrorState(error), message: error instanceof Error ? error.message : 'A decisão não foi confirmada pelo servidor.', retry: () => { void decide(action, decision); } });
    } finally {
      setBusyAction(null);
    }
  };

  const approvalActions = actionsState.actions.filter(action => action.status === 'awaiting_approval');
  const recentActions = actionsState.actions.filter(action => action.status !== 'awaiting_approval').slice(0, 12);
  const messages=wiaTranscript(chat.messages,chat.sessionId,lastTurn?.scope===accessToken?lastTurn:null);
  const requestPending = phase === 'CONSULTING' || phase === 'EXECUTING';
  const openSettings = <button type="button" onClick={onOpenSettings} className="min-h-11 rounded-lg border px-3 text-xs font-semibold orkto-product-border orkto-product-control">Ver integrações</button>;

  return <div className="orkto-product orkto-wia-workspace wia-chat-shell" onKeyDown={event=>{
    if(event.key==='Escape'&&panel){setPanel(null);document.getElementById('wia-'+panel+'-trigger')?.focus();}
  }}>
    <header className="wia-chat-header">
      <div className="wia-chat-identity">
        <button type="button" className="wia-chat-mark" onClick={()=>{setSection('request');setPanel(null);}} aria-label="Voltar para a conversa WIA"><img src="/wia-favicon.svg" alt="" width="32" height="32"/></button>
        <div className="wia-chat-title"><h1>WIA</h1><p>{section==='request'?'Sua inteligência operacional':section==='approvals'?'Revisar ações':'Atividade registrada'}</p></div>
      </div>
      <div className="wia-chat-tools">
        <button type="button" id="wia-conversations-trigger" aria-label="Conversas da WIA" title="Conversas da WIA" aria-expanded={panel==='conversations'} aria-controls="wia-conversations-panel" disabled={requestPending} onClick={()=>setPanel(panel==='conversations'?null:'conversations')}><History size={19}/></button>
        <button type="button" className="wia-approval-tool" aria-label={approvalActions.length?`Aprovações: ${approvalActions.length} pendentes`:'Aprovações'} title="Aprovações" aria-pressed={section==='approvals'} disabled={requestPending} onClick={()=>{setSection(section==='approvals'?'request':'approvals');setPanel(null);}}><ShieldCheck size={19}/>{approvalActions.length>0&&<span>{approvalActions.length}</span>}</button>
        <button type="button" aria-label="Atividade e ações da WIA" title="Atividade e ações da WIA" aria-pressed={section==='history'} disabled={requestPending} onClick={()=>{setSection(section==='history'?'request':'history');setPanel(null);}}><ClipboardList size={19}/></button>
        <button type="button" id="wia-options-trigger" aria-label="Opções da WIA" title="Opções da WIA" aria-expanded={panel==='options'} aria-controls="wia-options-panel" onClick={()=>setPanel(panel==='options'?null:'options')}><Settings2 size={19}/></button>
        <button type="button" aria-label="Nova conversa" title="Nova conversa" disabled={requestPending||chat.loading} onClick={()=>{clearAnswer();chat.start();setSection('request');setPanel(null);}}><Plus size={20}/></button>
      </div>
    </header>
    {panel==='conversations'&&<aside id="wia-conversations-panel" className="wia-chat-panel" aria-label="Conversas anteriores">
      <div className="wia-panel-heading"><h2>Suas conversas</h2><button type="button" aria-label="Fechar conversas" onClick={()=>setPanel(null)}><X size={18}/></button></div>
      {chat.sessions.length===0?<p className="wia-chat-footnote">Suas conversas salvas aparecerão aqui.</p>:<ul>{chat.sessions.map(session=><li key={session.id}><button type="button" aria-current={session.id===chat.sessionId?'true':undefined} onClick={()=>{clearAnswer();setSection('request');setPanel(null);void chat.refresh(session.id);}}><span>{session.title}</span><time dateTime={session.updatedAt}>{new Date(session.updatedAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'})}</time></button></li>)}</ul>}
    </aside>}
    {panel==='options'&&<aside id="wia-options-panel" className="wia-chat-panel" aria-label="Opções da WIA">
      <div className="wia-panel-heading"><h2>Opções da WIA</h2><button type="button" aria-label="Fechar opções" onClick={()=>setPanel(null)}><X size={18}/></button></div>
      <WiaRuntimeStatus accessToken={accessToken} onOpenSettings={onOpenSettings}/>
      <details className="wia-chat-option"><summary>Consultar uma proposta pelo ID</summary><ProposalRecoveryRequest onDraft={text=>{setPrompt(text);setSection('request');setPanel(null);}}/></details>
      <details className="wia-chat-option"><summary>Ver prévia do pedido</summary><WiaPlanPreview message={prompt} accessToken={accessToken} disabled={requestPending}/></details>
      <button type="button" className="wia-panel-link" onClick={()=>{setSection('history');setPanel(null);}}>Ver atividade e ações registradas</button>
    </aside>}
    {section==='request'&&<>
      <WiaConversation accessToken={accessToken} messages={messages} pending={phase==='CONSULTING'&&!routeResult} loading={chat.loading} error={chat.error} truncated={chat.truncated}
        onReload={()=>void chat.refresh(chat.sessionId)} onSuggestion={text=>{setPrompt(text);document.getElementById('wia-request')?.focus();}}
        reviewRequired={Boolean(routeResult?.decision.requiresApproval)} onReview={()=>setSection('approvals')}/>
      <div className="wia-chat-composer">
        {requestError&&<div className="wia-chat-error" role="alert"><p>{requestError.message}</p><div>
          {requestError.retry&&<button type="button" disabled={requestPending||chat.loading} onClick={requestError.retry}>Tentar o mesmo envio</button>}
          {requestError.status==='configuration_required'&&<button type="button" onClick={()=>setPanel('options')}>Ver configuração</button>}
          <button type="button" aria-label="Fechar aviso" onClick={()=>setRequestError(null)}><X size={16}/></button>
        </div></div>}
        <PromptInput value={prompt} onChange={setPrompt} onSubmit={message=>void submitPrompt(message)} busy={requestPending}
          disabled={chat.loading} placeholder="Converse com a WIA…" reviewLabel="IA da ORKTO"
          helperText="Enter envia · Shift + Enter quebra a linha" sendLabel="Enviar mensagem" busyLabel="Aguardando resposta"/>
        <p className="wia-chat-caution">A WIA pode errar. Revise antes de agir.</p>
      </div>
    </>}
    <div className={section==='request'?'hidden':'wia-chat-secondary'}>
      {section === 'approvals' && <div className="space-y-5">
        <section aria-labelledby="wia-approvals-title" className="space-y-3">
          <div className="flex items-end justify-between gap-3"><div><h2 id="wia-approvals-title" className="mt-1 text-base font-semibold">Aguardando aprovação</h2></div><span className="text-xs orkto-product-muted">{actionsState.status === 'success' ? approvalActions.length : '—'}</span></div>
          {requestError&&<div className="wia-chat-error" role="alert"><p>{requestError.message}</p><div>{requestError.retry&&<button type="button" disabled={Boolean(busyAction)||requestPending} onClick={requestError.retry}>Tentar novamente</button>}<button type="button" aria-label="Fechar aviso" onClick={()=>setRequestError(null)}><X size={16}/></button></div></div>}
          {actionsState.status === 'loading' && <LoadingState rows={2} label="Carregando ações que aguardam aprovação" />}
          {(actionsState.status === 'error' || actionsState.status === 'offline') && <ErrorState title="Não foi possível carregar as aprovações" message={actionsState.message || 'A fila de aprovação não respondeu.'} onRetry={() => void loadActions()} />}
          {actionsState.status === 'permission_denied' && <PermissionState message={actionsState.message || 'Você não tem acesso à fila de aprovação da WIA.'} />}
          {actionsState.status === 'configuration_required' && <ConfigurationRequired message={actionsState.message || 'A WIA precisa de configuração para carregar esta fila.'} action={openSettings} />}
          {actionsState.status === 'backend_pending' && <BackendPending title="Fila de aprovação pendente neste ambiente" message={actionsState.message || 'A API de ações não está disponível aqui.'} />}
          {actionsState.status === 'success' && approvalActions.length === 0 && <EmptyState title="Nenhuma aprovação pendente" description="A API não retornou ações aguardando aprovação." />}
          {approvalActions.map(action => {
            const whatsappReply=actionIsWhatsAppReply(action);
            const conversationId=typeof action.payload?.conversationId==='string'?action.payload.conversationId:null;
            const serviceWindowEndsAt=typeof action.payload?.serviceWindowEndsAt==='string'?action.payload.serviceWindowEndsAt:null;
            const actionDraft=typeof action.payload?.messageDraft==='string'?action.payload.messageDraft:'';
            const draftIsInWindow=Boolean(serviceWindowEndsAt&&Date.parse(serviceWindowEndsAt)>Date.now()&&!actionExpired(action));
            return <article key={action.id} id={`wia-approval-${action.id}`} tabIndex={-1} className="rounded-xl border p-4 orkto-product-border orkto-product-surface"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{actionTitle(action)}</h3><StatusBadge tone="attention">{actionExpired(action) ? 'Revisão expirada' : 'Aguardando aprovação'}</StatusBadge></div>{actionPayloadText(action) && <blockquote className="mt-3 border-l-2 pl-3 text-sm leading-6 orkto-product-muted" style={{ borderColor: 'var(--orkto-brand)' }}>{actionPayloadText(action)}</blockquote>}<p className="mt-3 text-xs leading-5 orkto-product-muted">{action.rationale || 'Motivo não retornado pelo servidor.'}</p>{action.confidence != null && <p className="mt-1 text-[11px] orkto-product-subtle">Confiança retornada: {Math.round(action.confidence * 100)}%</p>}<p className="mt-1 text-[11px] orkto-product-subtle">{action.approval_expires_at ? `Revisão válida até ${new Date(action.approval_expires_at).toLocaleString('pt-BR')}` : action.created_at ? new Date(action.created_at).toLocaleString('pt-BR') : 'Data não retornada'} · {action.run_id ? `execução ${action.run_id}` : 'sem execução vinculada'}</p>{whatsappReply&&serviceWindowEndsAt&&<p className="mt-1 text-[11px] orkto-product-subtle">Janela de atendimento registrada até {new Date(serviceWindowEndsAt).toLocaleString('pt-BR')}.</p>}<div className="mt-4 flex flex-wrap gap-2">{whatsappReply&&conversationId&&onOpenConversation&&<button type="button" disabled={!!busyAction} onClick={()=>onOpenConversation(conversationId,draftIsInWindow?actionDraft:'',action.id)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-xs font-medium orkto-product-border orkto-product-control">{draftIsInWindow?'Levar rascunho ao Inbox':'Abrir conversa'}</button>}<button type="button" disabled={!!busyAction || actionExpired(action)} onClick={() => void decide(action, 'approve')} className="orkto-product-primary inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-semibold disabled:opacity-55">{busyAction === action.id ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}{whatsappReply?'Aprovar tarefa de resposta':'Aprovar e criar tarefa interna'}</button><button type="button" disabled={!!busyAction} onClick={() => void decide(action, 'reject')} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-xs font-medium orkto-product-border orkto-product-control disabled:opacity-55"><X size={14} />Rejeitar</button></div><p className="mt-2 text-[11px] leading-4 orkto-product-subtle">{whatsappReply?'A aprovação cria uma tarefa interna. O rascunho pode ser editado no Inbox; o envio sempre exige ação explícita.':'A aprovação atual cria uma tarefa interna. O canal externo não é enviado por esta ação.'}</p></article>;
          })}
        </section>

        {actionNotice && <div role="status" className="rounded-xl border p-4 text-sm orkto-product-border orkto-product-surface"><p className="font-semibold">{actionNotice.action.status === 'executed' ? 'Execução interna confirmada' : actionNotice.action.status === 'rejected' ? 'Ação rejeitada' : 'Estado atualizado'}</p><p className="mt-1 text-xs leading-5 orkto-product-muted">{externalDeliveryLabel(actionNotice.externalDelivery) || `Status registrado: ${actionNotice.action.status}.`}</p></div>}
      </div>}

      {section === 'history' && <aside className="space-y-5" aria-label="Histórico de ações">
        {actionsState.status === 'permission_denied' && <PermissionState message="Seu acesso não permite consultar este histórico." />}
        {['error','offline','configuration_required','backend_pending'].includes(actionsState.status) && <ErrorState title="Histórico indisponível" message={actionsState.message || 'Não foi possível carregar as ações.'} onRetry={() => void loadActions()} />}

        <section className="rounded-xl border p-4 orkto-product-border orkto-product-surface" aria-labelledby="wia-activity-title"><div className="flex items-center justify-between gap-3"><h2 id="wia-activity-title" className="text-sm font-semibold">Histórico de ações</h2><button type="button" onClick={() => void loadActions()} aria-label="Atualizar ações registradas" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg orkto-product-muted hover:bg-[var(--orkto-surface-2)]"><RefreshCw size={15} /></button></div>{actionsState.status === 'loading' && <div className="mt-3"><LoadingState rows={3} label="Carregando ações persistidas" /></div>}{actionsState.status === 'success' && recentActions.length === 0 && <p className="mt-3 text-xs leading-5 orkto-product-muted">Nenhuma ação concluída ou preparada retornada. Pendências ficam em Aprovações.</p>}{actionsState.status === 'success' && recentActions.length > 0 && <ol className="mt-3 divide-y orkto-product-border">{recentActions.map(action => <li key={action.id} className="py-3"><div className="flex items-start justify-between gap-2"><p className="text-xs font-medium">{actionTitle(action)}</p><StatusBadge tone={action.status === 'executed' ? 'success' : action.status === 'failed' ? 'critical' : action.status === 'awaiting_approval' ? 'attention' : 'neutral'}>{actionStatusLabel(action.status)}</StatusBadge></div><p className="mt-1 line-clamp-2 text-[11px] leading-4 orkto-product-muted">{actionPayloadText(action) || action.rationale || 'Sem resumo retornado.'}</p><p className="mt-1 text-[10px] orkto-product-subtle">{action.created_at ? new Date(action.created_at).toLocaleString('pt-BR') : 'Data não retornada'}</p></li>)}</ol>}</section>
      </aside>}
    </div>
  </div>;
}

import {loadTrustedWiaContext,WiaContextError,type WiaContextRefs} from './wia-context.ts';
import { routeT0Request } from './wia-t0.ts';
import { executeTrustedT0, t0Agent } from './wia-trusted.ts';
import { geminiTestConfiguration, prepareTrustedGemini, TrustedModelError } from './wia-gemini.ts';
import { estimateModelCost } from './cost-governor.ts';
import { loadChatContext, saveChatMessage } from './wia-chat.ts';
import { parseWiaSale, salePreviewText } from './wia-sale.ts';

export class WiaRequestError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

/** Called only after JWT, pilot, membership, role, plan and feature checks. */
export async function prepareTrustedRequest(db: any, input: {
  workspaceId:string; actorId:string; requestId:string; traceId:string;
  message:string; monthlyLimit:number|null; fingerprint:string; sessionId?:string; contextRefs?:WiaContextRefs; reportId?:string;
}, env: {get(name:string):string|undefined}, send:typeof fetch=fetch) {
  // Enable only after the matching web confirmation UI is published.
  const sale=input.reportId||env.get('WIA_SALES_ENABLED')!=='ON'?null:parseWiaSale(input.message);
  const route=input.reportId||sale?null:routeT0Request(input.message);
  const configuration=route||sale?null:geminiTestConfiguration(env,input.workspaceId);
  if(!route&&!sale&&!configuration)throw new WiaRequestError(423,'CONFIGURATION_REQUIRED');
  const agent=input.reportId?'reporting_agent':route?t0Agent(route.name):'sales_agent';
  const common={p_actor_user_id:input.actorId,p_workspace_id:input.workspaceId,p_trace_id:input.traceId,
    p_agent:agent,p_request_id:input.requestId};
  const {data:started,error:startError}=await db.rpc('orkto_wia_claim_request',{
    ...common,p_monthly_limit:input.monthlyLimit,p_fingerprint:input.fingerprint,
  });
  if(startError) {
    if(startError.message==='ORKTO_RATE_LIMITED')throw new WiaRequestError(429,'RATE_LIMITED');
    if(startError.message==='ORKTO_IDEMPOTENCY_CONFLICT')throw new WiaRequestError(409,'IDEMPOTENCY_CONFLICT');
    throw new WiaRequestError(503,'INTERNAL_ERROR');
  }
  if(!started?.wia_run_id)throw new WiaRequestError(503,'INTERNAL_ERROR');
  const base={traceId:input.traceId,runId:input.traceId,serviceRunId:started.wia_run_id,agent};
  const chat = input.sessionId ? { ...input, sessionId: input.sessionId,runId:started.wia_run_id } : null;
  if(started.result==='REPLAY') {
    if(started.status!=='succeeded'||!started.runtime_response)throw new WiaRequestError(409,'CONFLICT');
    const saved=started.runtime_response;
    if (chat) {
      try {
        await saveChatMessage(db,chat,'user',input.message);
        await saveChatMessage(db,chat,'assistant',saved.decision.messageDraft);
      } catch { throw new WiaRequestError(503,'CHAT_PERSISTENCE_UNAVAILABLE'); }
    }
    return {...base,result:'REPLAY',replayed:true,path:saved.path,mode:saved.mode,
      decision:saved.decision,usage:saved.usage,toolExecutions:saved.toolExecutions,salesDraft:saved.salesDraft,
      ...(chat?{chatPersistence:'persisted',sessionId:chat.sessionId}:{})};
  }
  if(started.result!=='STARTED')throw new WiaRequestError(503,'INTERNAL_ERROR');
  let payload;

  try {
    if (chat) await saveChatMessage(db,chat,'user',input.message);
    if(sale) {
      payload={contextRefs:[],path:'t0',mode:'live',salesDraft:sale,
        decision:{action:'answer',messageDraft:salePreviewText(sale),sourceIds:[],confidenceSignal:'high',
          requiresApproval:false,reasonCode:'sale_confirmation_required'},toolExecutions:[],
        usage:{provider:'none',modelFamily:'deterministic',gateway:'supabase-edge',model:'t0-deterministic',
          requestedModel:'t0-deterministic',selectedModel:'t0-deterministic',actualModel:'t0-deterministic',
          taskType:'fast',fallbackUsed:false,promptTokens:0,cachedInputTokens:0,completionTokens:0,totalTokens:0,latencyMs:0,status:'succeeded'}};
    } else if(route) {
      const prepared=await executeTrustedT0(db,input.workspaceId,route);
      payload={contextRefs:prepared.sourceIds,path:'t0',mode:'live',decision:prepared.decision,
        toolExecutions:prepared.toolExecutions,usage:{provider:'none',modelFamily:'deterministic',gateway:'supabase-edge',
          model:'t0-deterministic',requestedModel:'t0-deterministic',selectedModel:'t0-deterministic',actualModel:'t0-deterministic',
          taskType:'fast',fallbackUsed:false,promptTokens:0,cachedInputTokens:0,completionTokens:0,totalTokens:0,
          latencyMs:prepared.durationMs,status:'succeeded'}};
    } else {
      let report:any=null;
      if(input.reportId){
        const selected=await db.from('orkto_reports').select('id,version,metrics,report_type,period_start,period_end,interpretation')
          .eq('workspace_id',input.workspaceId).eq('id',input.reportId).maybeSingle();
        if(selected.error)throw new WiaRequestError(503,'INTERNAL_ERROR');
        if(!selected.data)throw new WiaRequestError(404,'NOT_FOUND');
        if(selected.data.interpretation!==null)throw new WiaRequestError(409,'CONFLICT');
        report=selected.data;
        if(JSON.stringify(report.metrics).length>16000)throw new WiaRequestError(400,'VALIDATION_FAILED');
      }
      // Validate the supplier tariff before reserving Pulsos.
      const tariffAt = Date.now();
      const tariffResult=await db.from('orkto_model_tariffs').select('*').eq('provider','gemini')
        .eq('model',configuration!.model).lte('effective_from',new Date(tariffAt).toISOString())
        .order('effective_from',{ascending:false}).limit(1).maybeSingle();
      const tariff=tariffResult.error?null:tariffResult.data;
      const approvedTariff=tariff?{version:tariff.version,provider:tariff.provider,model:tariff.model,
        effectiveFrom:tariff.effective_from,effectiveUntil:tariff.effective_until,
        inputMicrousdPerMillion:Number(tariff.input_microusd_per_million),outputMicrousdPerMillion:Number(tariff.output_microusd_per_million),
        cachedMicrousdPerMillion:Number(tariff.cached_microusd_per_million)}:null;
      try{
        if(!estimateModelCost(approvedTariff,{provider:'gemini',model:configuration!.model,input:0,cached:0,output:0},tariffAt))
          throw new Error('tariff_missing');
      }catch{throw new WiaRequestError(423,'MODEL_TARIFF_REQUIRED');}
      // Only this actor's selected chat can provide continuity. History is untrusted prose, not business evidence.
      const history = chat ? await loadChatContext(db,chat) : [];
      // Never send full contacts or proposal details.
      const [quotes,clients]=report?[{data:[],error:null},{count:0,error:null}]:await Promise.all([
        db.from('quotes').select('id').eq('workspace_id',input.workspaceId).is('archived_at',null)
          .in('status',['pending','sent','viewed']).limit(51),
        db.from('clients').select('id',{count:'exact',head:true}).eq('workspace_id',input.workspaceId).is('archived_at',null),
      ]);
      if(quotes.error||clients.error||!Number.isInteger(clients.count))throw new Error('query_failed');
      const rows=(quotes.data||[]).slice(0,50);
      let scoped;
      try { scoped=await loadTrustedWiaContext(db,input.workspaceId,input.contextRefs,input.message); }
      catch(error){if(error instanceof WiaContextError)throw new WiaRequestError(error.status,error.code);throw error;}
      // Reserve only once all inputs are ready, immediately before inference.
      const reservation=await db.rpc('orkto_reserve_pulso',{p_workspace_id:input.workspaceId,p_request_key:input.traceId,p_class:'normal'});
      if(reservation.error||reservation.data?.allowed!==true)throw new WiaRequestError(423,'PULSO_CONFIGURATION_OR_LIMIT');

      const prepared=await prepareTrustedGemini({...configuration!,message:input.message,history,
        context:report?{reportMetrics:report.metrics,reportType:report.report_type,reportPeriod:{start:report.period_start,end:report.period_end}}
          :{openQuotes:rows.length,clients:clients.count,truncated:(quotes.data||[]).length>50,relevantMemories:scoped.relevantMemories,memoryCoveragePartial:scoped.coveragePartial,
            ...(scoped.recentMessages.length?{recentMessages:scoped.recentMessages}:{})},
        sourceIds:report?['report:'+report.id]:scoped.sourceIds},send);
      const estimate=estimateModelCost(approvedTariff,
        {provider:prepared.usage.provider,model:prepared.usage.model,input:prepared.usage.promptTokens,cached:prepared.usage.cachedInputTokens,output:prepared.usage.completionTokens},tariffAt);
      const usage={...prepared.usage,costEstimate:estimate,costState:estimate?'estimated':'tariff_missing',actualCashCost:null};
      if(report&&!['answer','create_draft'].includes(prepared.decision.action))throw new WiaRequestError(503,'PROVIDER_RESPONSE_INVALID');
      const decision=report?{...prepared.decision,action:'answer',requiresApproval:false,reasonCode:'report_interpretation'}:prepared.decision;
      payload={contextRefs:prepared.sourceIds,path:'model',mode:'live',decision,
        usage,toolExecutions:prepared.toolExecutions,...(report?{reportSnapshot:{id:report.id,version:report.version,metrics:report.metrics}}:{})};
      // Pulso settlement is part of orkto_wia_finish_request, together with audit.
    }
  } catch(error) {

    const configurationRequired=error instanceof Error&&error.message==='PLAYBOOK_CONFIGURATION_REQUIRED';
    const category=error instanceof TrustedModelError?error.category
      :error instanceof WiaRequestError?error.code.toLowerCase()
      :configurationRequired?'playbook_configuration_required':'trusted_context_query_failed';
    const failed=await db.rpc('orkto_wia_finish_request',{...common,p_status:'failed',p_payload:{errorCategory:category}});
    if(failed.error)throw new WiaRequestError(503,'INTERNAL_ERROR');
    if(configurationRequired)throw new WiaRequestError(423,'CONFIGURATION_REQUIRED');
    if(error instanceof WiaRequestError)throw error;
    if(route)throw new WiaRequestError(503,'INTERNAL_ERROR');
    if(error instanceof TrustedModelError && error.category==='provider_timeout')
      throw new WiaRequestError(503,'MODEL_TIMEOUT');
    if(error instanceof TrustedModelError && error.category==='provider_output_limit')
      throw new WiaRequestError(503,'MODEL_OUTPUT_LIMIT');
    if(error instanceof TrustedModelError && error.category.startsWith('model_'))
      throw new WiaRequestError(error.category==='model_rate_limited'?429:503,error.category.toUpperCase());
    throw new WiaRequestError(503,'MODEL_UNAVAILABLE');
  }
  const {data:completed,error:completeError}=await db.rpc('orkto_wia_finish_request',{
    ...common,p_status:'succeeded',p_payload:payload,
  });
  // A failed/ambiguous commit must never be rendered as success or trigger a model retry here.
  if(completeError||!completed?.wia_run_id)throw new WiaRequestError(503,'INTERNAL_ERROR');
  if (chat) {
    try { await saveChatMessage(db,chat,'assistant',payload.decision.messageDraft); }
    catch { throw new WiaRequestError(503,'CHAT_PERSISTENCE_UNAVAILABLE'); }
  }
  return {...base,result:completed.result,path:payload.path,mode:payload.mode,decision:payload.decision,
    usage:payload.usage,toolExecutions:payload.toolExecutions,salesDraft:'salesDraft' in payload?payload.salesDraft:undefined,replayed:false,
    ...(chat?{chatPersistence:'persisted',sessionId:chat.sessionId}:{})};
}

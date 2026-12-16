import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {readMetaBody,metaMessageFingerprint,metaReceiptOutcome,metaIngestConfirmed,metaRecipientMatches,metaMediaReference,metaMediaContent,metaInboundText} from './event-boundary.ts';
import {shouldPrepareWhatsAppReplyReview,stableWiaId,whatsappReplyReviewDraft} from './wia-review.ts';
import {notifyInboundMessage} from './push.ts';

const numericId=z.string().regex(/^\d{5,30}$/);
const unixTime=z.string().regex(/^\d{1,12}$/);
const message=z.object({
  id:z.string().min(1).max(300),from:numericId,timestamp:unixTime,
  type:z.string().regex(/^[a-z_]{1,40}$/),text:z.object({body:z.string().min(1).max(65536)}).optional(),
}).passthrough();
const status=z.object({
  id:z.string().min(1).max(300),status:z.enum(['sent','delivered','read','failed']),
  timestamp:unixTime,recipient_id:numericId,
}).passthrough();
const envelope=z.object({
  object:z.literal('whatsapp_business_account'),
  entry:z.array(z.object({id:numericId,changes:z.array(z.object({
    field:z.string().max(80),value:z.object({
      metadata:z.object({phone_number_id:numericId}).passthrough(),
      messages:z.array(message).max(100).optional(),statuses:z.array(status).max(100).optional(),
    }).passthrough(),
  }).strict()).max(100)}).strict()).max(100),
}).strict();

function plain(statusCode:number,body:string){return new Response(body,{status:statusCode,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}})}
function json(statusCode:number,code:string,requestId:string){return new Response(JSON.stringify({code,requestId}),{status:statusCode,headers:{'content-type':'application/json','cache-control':'no-store','x-request-id':requestId}})}
async function hex(bytes:ArrayBuffer){return Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('')}
async function sha256(value:string){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))}
async function signatureValid(raw:Uint8Array,supplied:string|null,secret:string){
  if(!secret||!/^sha256=[a-f0-9]{64}$/.test(supplied||''))return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const actual=await crypto.subtle.sign('HMAC',key,raw);
  const expected=new Uint8Array(32);for(let i=0;i<32;i++)expected[i]=Number.parseInt(supplied!.slice(7+i*2,9+i*2),16);
  const received=new Uint8Array(actual);let diff=0;for(let i=0;i<received.length;i++)diff|=received[i]^expected[i];return diff===0;
}
function occurredAt(value:string){const ms=Number(value)*1000;if(!Number.isFinite(ms)||ms<0||ms>8.64e15)throw new Error('invalid_timestamp');return new Date(ms).toISOString()}

async function ensureInboundWiaReplyReview(admin:any,input:{workspaceId:string;providerEventId:string;serviceMode:unknown;humanTakeover:unknown}){
  if(input.providerEventId.length>400)return false;
  const {data:message,error:messageError}=await admin.from('orkto_messages')
    .select('id,conversation_id,sent_at,direction,message_type,metadata')
    .eq('workspace_id',input.workspaceId).eq('external_event_id',input.providerEventId.replace(/^message:/,''))
    .maybeSingle();
  if(messageError)return false;
  if(!message||message.direction!=='incoming'||message.message_type!=='text'||message.metadata?.content_state==='unsupported')return true;
  if(!shouldPrepareWhatsAppReplyReview({serviceMode:input.serviceMode,humanTakeover:input.humanTakeover,
    messageType:message.message_type,receivedAt:message.sent_at}))return true;

  const runId=await stableWiaId(input.workspaceId,`run:${input.providerEventId}`);
  const actionId=await stableWiaId(input.workspaceId,`action:${input.providerEventId}`);
  const traceId=runId;
  const idempotencyKey=`meta-whatsapp-reply:${runId}`;
  const sourceIds=[`conversation:${message.conversation_id}`,`message:${message.id}`];
  const messageDraft=whatsappReplyReviewDraft();
  const contextRefs=[`conversation:${message.conversation_id}`,`message:${message.id}`];
  const serviceWindowEndsAt=new Date(Date.parse(message.sent_at)+24*60*60*1000).toISOString();
  const {error:runError}=await admin.from('orkto_wia_runs').upsert({
    id:runId,workspace_id:input.workspaceId,user_id:null,feature:'whatsapp_inbound_reply',agent:'followup_agent',
    task_type:'whatsapp_reply_draft',status:'succeeded',provider:'none',model:'deterministic_whatsapp_reply_v1',
    trace_id:traceId,context_refs:contextRefs,summary:messageDraft,started_at:message.sent_at,
    completed_at:new Date().toISOString(),
  },{onConflict:'workspace_id,trace_id',ignoreDuplicates:true});
  if(runError)return false;
  const [{error:actionError},{error:eventError}]=await Promise.all([
    admin.from('orkto_wia_actions').upsert({
      id:actionId,workspace_id:input.workspaceId,run_id:runId,action_type:'request_approval',
      payload:{channel:'whatsapp',conversationId:message.conversation_id,incomingMessageId:message.id,
        sourceIds,messageDraft,serviceWindowEndsAt},
      rationale:'Rascunho determinístico preparado para revisão no modo de atendimento configurado. Não houve chamada de modelo nem envio externo; a aprovação cria somente uma tarefa interna.',
      risk_level:'low',confidence:null,status:'awaiting_approval',requires_approval:true,
      idempotency_key:idempotencyKey,approval_expires_at:serviceWindowEndsAt,created_by:null,
    },{onConflict:'workspace_id,idempotency_key',ignoreDuplicates:true}),
    admin.from('orkto_wia_events').upsert({
      workspace_id:input.workspaceId,run_id:runId,actor_user_id:null,event_type:'wia.whatsapp_reply.prepared',
      source:'channel',entity_type:'wia_action',entity_ref:actionId,idempotency_key:`meta-whatsapp-reply-event:${runId}`,
      payload:{conversation_id:message.conversation_id,message_id:message.id,action_id:actionId,
        service_mode:input.serviceMode,requires_approval:true,external_send:false},
      occurred_at:new Date().toISOString(),
    },{onConflict:'workspace_id,idempotency_key',ignoreDuplicates:true}),
  ]);
  return !actionError&&!eventError;
}

/** Grava a referência da mídia e a legenda na mensagem já confirmada.
 * Melhor esforço: a mensagem e o aviso já estão salvos; uma falha aqui não
 * pede reentrega da Meta (que duplicaria o trabalho já confirmado). */
async function attachMediaReference(admin:any,workspaceId:string,stored:unknown,item:{type:string}&Record<string,unknown>){
  const ref=metaMediaReference(item);if(!ref)return;
  const row=(Array.isArray(stored)?stored[0]:stored) as {message_id?:string}|null;
  if(!row?.message_id)return;
  const {data:current,error}=await admin.from('orkto_messages').select('content,metadata')
    .eq('workspace_id',workspaceId).eq('id',row.message_id).maybeSingle();
  if(error||!current)return;
  const metadata={...(current.metadata&&typeof current.metadata==='object'?current.metadata:{}),media:ref};
  await admin.from('orkto_messages').update({metadata,content:metaMediaContent(String(current.content||''),ref)})
    .eq('workspace_id',workspaceId).eq('id',row.message_id);
}

/** Marca o tipo original (botão, lista, localização...) numa mensagem gravada como texto.
 * Melhor esforço, como a mídia: a mensagem já está confirmada. */
async function tagInboundType(admin:any,workspaceId:string,stored:unknown,type:string){
  const row=(Array.isArray(stored)?stored[0]:stored) as {message_id?:string;decision?:string}|null;
  if(!row?.message_id||row.decision!=='APPLIED')return;
  const {data:current,error}=await admin.from('orkto_messages').select('metadata')
    .eq('workspace_id',workspaceId).eq('id',row.message_id).maybeSingle();
  if(error||!current)return;
  const metadata={...(current.metadata&&typeof current.metadata==='object'?current.metadata:{}),provider_message_type:type};
  await admin.from('orkto_messages').update({metadata}).eq('workspace_id',workspaceId).eq('id',row.message_id);
}

function pushMediaLabel(type:string):string{
  return ({image:'📷 Foto',audio:'🎤 Áudio',video:'🎬 Vídeo',document:'📄 Documento',sticker:'Figurinha'} as Record<string,string>)[type]||'Nova mensagem';
}

Deno.serve(async(req:Request)=>{
  const requestId=crypto.randomUUID();
  const verifyToken=Deno.env.get('META_WEBHOOK_VERIFY_TOKEN')||'';
  if(req.method==='GET'){
    const url=new URL(req.url);const mode=url.searchParams.get('hub.mode');const token=url.searchParams.get('hub.verify_token');const challenge=url.searchParams.get('hub.challenge');
    if(mode!=='subscribe'||!verifyToken||token!==verifyToken||!challenge||challenge.length>500)return plain(403,'Forbidden');
    return plain(200,challenge);
  }
  if(req.method!=='POST')return json(405,'METHOD_NOT_ALLOWED',requestId);
  const appSecret=Deno.env.get('META_APP_SECRET')||'';
  const length=Number(req.headers.get('content-length')||'0');if(length>1_048_576)return json(413,'PAYLOAD_TOO_LARGE',requestId);
  let raw:Uint8Array|null;try{raw=await readMetaBody(req.body);}catch{return json(400,'PAYLOAD_INVALID',requestId);}
  if(!raw)return json(413,'PAYLOAD_TOO_LARGE',requestId);
  if(!await signatureValid(raw,req.headers.get('x-hub-signature-256'),appSecret))return json(401,'SIGNATURE_INVALID',requestId);
  let payload:z.infer<typeof envelope>;
  try{payload=envelope.parse(JSON.parse(new TextDecoder().decode(raw)))}catch{return json(400,'PAYLOAD_INVALID',requestId)}
  const url=Deno.env.get('SUPABASE_URL')||'';const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
  if(!url||!serviceKey)return json(503,'CONFIGURATION_REQUIRED',requestId);
  const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  let retryRequired=false;
  for(const entry of payload.entry)for(const change of entry.changes){
    if(change.field!=='messages')continue;
    const phoneNumberId=change.value.metadata.phone_number_id;
    for(const item of change.value.messages||[]){
      const eventId=`message:${item.id}`;const at=occurredAt(item.timestamp);
      const typed=item as {type:string}&Record<string,unknown>;
      // Botão, lista, localização, contato e reação chegam como texto legível.
      const inbound=metaInboundText(typed);
      const prepareReview=inbound!==null&&item.type!=='reaction';
      const fingerprint=await metaMessageFingerprint({eventId,phoneNumberId,wabaId:entry.id,from:item.from,type:item.type,at,
        text:inbound});
      const {data:claimed,error:claimError}=await admin.rpc('orkto_claim_meta_webhook_event',{
        p_phone_number_id:phoneNumberId,p_waba_id:entry.id,p_provider_event_id:eventId,
        p_payload_fingerprint:fingerprint,p_event_kind:'message',p_occurred_at:at,
      });
      const claim=Array.isArray(claimed)?claimed[0]:claimed;
      if(claimError){retryRequired=true;continue}
       if(claim?.decision==='DUPLICATE'){
         if(prepareReview&&typeof claim.workspace_id==='string'&&!await ensureInboundWiaReplyReview(admin,{
           workspaceId:claim.workspace_id,providerEventId:eventId,serviceMode:claim.service_mode,humanTakeover:claim.human_takeover,
         }))retryRequired=true;
         continue;
       }
       if(claim?.decision==='IN_PROGRESS'){retryRequired=true;continue;}
       if(claim?.decision!=='CLAIMED'||typeof claim.connection_id!=='string'||typeof claim.claim_token!=='string')continue;
      if(item.type==='text'&&inbound===null){retryRequired=true;continue;}
      const {data:stored,error:storeError}=await admin.rpc(inbound!==null?'orkto_ingest_meta_text_message':'orkto_ingest_meta_unsupported_message',{
         p_connection_id:claim.connection_id,p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_external_message_id:item.id,
        p_sender_phone:item.from,...(inbound!==null?{p_text:inbound}:{p_message_type:item.type}),p_occurred_at:at,
      });
      if(storeError||!metaIngestConfirmed(stored)){
         retryRequired=true;await admin.rpc('orkto_finish_meta_webhook_event',{p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_status:'failed',p_failure_category:'persistence_error'});
         continue;
      }
      if(inbound===null&&typeof claim.workspace_id==='string')await attachMediaReference(admin,claim.workspace_id,stored,typed);
      if(inbound!==null&&item.type!=='text'&&typeof claim.workspace_id==='string')await tagInboundType(admin,claim.workspace_id,stored,item.type);
      if(prepareReview&&typeof claim.workspace_id==='string'&&!await ensureInboundWiaReplyReview(admin,{
        workspaceId:claim.workspace_id,providerEventId:eventId,serviceMode:claim.service_mode,humanTakeover:claim.human_takeover,
      }))retryRequired=true;
      // Aviso no celular (app Android). Só para mensagem nova de verdade, nunca em reentrega.
      const storedRow=(Array.isArray(stored)?stored[0]:stored) as {decision?:string;conversation_id?:string}|null;
      if(storedRow?.decision==='APPLIED'&&typeof storedRow.conversation_id==='string'&&typeof claim.workspace_id==='string'&&item.type!=='reaction'){
        await notifyInboundMessage(admin,{workspaceId:claim.workspace_id,conversationId:storedRow.conversation_id,
          preview:inbound??pushMediaLabel(item.type)});
      }
    }
    for(const item of change.value.statuses||[]){
      const eventId=`status:${item.id}:${item.status}:${item.timestamp}`;const at=occurredAt(item.timestamp);
      const fingerprint=await sha256(JSON.stringify({eventId,phoneNumberId,wabaId:entry.id,recipient:item.recipient_id,at}));
      const {data:claimed,error:claimError}=await admin.rpc('orkto_claim_meta_webhook_event',{
        p_phone_number_id:phoneNumberId,p_waba_id:entry.id,p_provider_event_id:eventId,
        p_payload_fingerprint:fingerprint,p_event_kind:'status',p_occurred_at:at,
      });
      const claim=Array.isArray(claimed)?claimed[0]:claimed;
      if(claimError){retryRequired=true;continue}
       if(claim?.decision==='DUPLICATE')continue;
       if(claim?.decision==='IN_PROGRESS'){retryRequired=true;continue;}
       if(claim?.decision!=='CLAIMED'||typeof claim.workspace_id!=='string'||typeof claim.claim_token!=='string')continue;
      const {data:send,error:lookupError}=await admin.from('orkto_channel_send_requests').select('id,conversation_id')
        .eq('workspace_id',claim.workspace_id).eq('provider','meta_whatsapp_cloud').eq('provider_message_id',item.id).maybeSingle();
      if(lookupError){retryRequired=true;continue}
       // A receipt can beat persistence of the Graph send response. Keep it
       // retryable rather than acknowledging and losing the only delivery proof.
       if(!send?.id){
         retryRequired=true;
         await admin.rpc('orkto_finish_meta_webhook_event',{p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_status:'failed',p_failure_category:'send_reference_pending'});
         continue;
       }
      const {data:conversation,error:conversationError}=await admin.from('orkto_conversations').select('contact_phone')
        .eq('workspace_id',claim.workspace_id).eq('id',send.conversation_id).maybeSingle();
      if(conversationError){retryRequired=true;continue;}
      if(!metaRecipientMatches(item.recipient_id,conversation?.contact_phone)){
        const {data:finished,error:finishError}=await admin.rpc('orkto_finish_meta_webhook_event',{p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_status:'failed',p_failure_category:'recipient_mismatch'});
        if(finishError||finished!==true)retryRequired=true;continue;
      }
      const {data:receiptDecision,error:receiptError}=await admin.rpc('orkto_record_meta_receipt',{
        p_workspace_id:claim.workspace_id,p_send_request_id:send.id,
        p_provider_event_id:eventId,p_payload_fingerprint:fingerprint,p_provider_message_id:item.id,
        p_provider_status:item.status,p_occurred_at:at,
      });
       if(receiptError){retryRequired=true;await admin.rpc('orkto_finish_meta_webhook_event',{p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_status:'failed',p_failure_category:'delivery_persistence_error'});continue}
       const outcome=metaReceiptOutcome(receiptDecision);
       const {data:finished,error:finishError}=await admin.rpc('orkto_finish_meta_webhook_event',{p_provider_event_id:eventId,p_claim_token:claim.claim_token,p_status:outcome.status,p_failure_category:outcome.failureCategory});
       if(outcome.retry||finishError||finished!==true)retryRequired=true;
    }
  }
  return retryRequired?json(503,'RETRY_REQUIRED',requestId):json(200,'ACCEPTED',requestId);
});

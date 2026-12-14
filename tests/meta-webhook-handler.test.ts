import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';

const secret='synthetic-meta-app-secret';
const workspace='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const conversation='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const message='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let handler:(request:Request)=>Response|Promise<Response>;
const originalFetch=globalThis.fetch,originalDeno=globalThis.Deno;
let claim='CLAIMED',ingest:unknown=[{decision:'APPLIED',conversation_id:conversation,message_id:message}];
let recipient='5511999990000',finishFails=false,finishFalse=false,sendMissing=false;
let wiaActionFails=false;
let serviceMode:'manual'|'assisted'|'controlled'='manual',humanTakeover=false,messageSentAt=new Date(Date.now()-5_000).toISOString();
const calls:Array<{path:string;body:any}>=[];
before(async()=>{
 globalThis.Deno={env:{get:name=>({META_APP_SECRET:secret,META_WEBHOOK_VERIFY_TOKEN:'synthetic-verify',
  SUPABASE_URL:'https://fixture-supabase.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key'}[name])},serve:fn=>{handler=fn;}};
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://fixture-supabase.invalid','No live HTTP permitted');
  const path=url.pathname,body=init?.body?JSON.parse(String(init.body)):null;calls.push({path,body});
  if(path.endsWith('/orkto_claim_meta_webhook_event'))return Response.json([{decision:claim,workspace_id:workspace,connection_id:workspace,service_mode:serviceMode,human_takeover:humanTakeover,claim_token:workspace}]);
  if((path.endsWith('/orkto_ingest_meta_text_message')||path.endsWith('/orkto_ingest_meta_unsupported_message')))return Response.json(ingest);
  if(path.endsWith('/orkto_finish_meta_webhook_event'))return finishFails?Response.json({message:'fixture unavailable'},{status:503}):Response.json(!finishFalse);
  if(path.endsWith('/orkto_record_meta_receipt'))return Response.json('APPLIED');
  if(path.endsWith('/orkto_channel_send_requests'))return Response.json(sendMissing?null:{id:message,conversation_id:conversation});
  if(path.endsWith('/orkto_messages')&&url.searchParams.get('id')){
   assert.equal(url.searchParams.get('workspace_id'),`eq.${workspace}`);assert.equal(url.searchParams.get('id'),`eq.${message}`);
   if((init?.method||'GET').toUpperCase()==='PATCH')return new Response(null,{status:204});
   return Response.json({content:'Imagem recebida no WhatsApp. O conteúdo não foi processado pela ORKTO.',metadata:{content_state:'unsupported',provider_message_type:'image'}});
  }
  if(path.endsWith('/orkto_messages')){
   assert.equal(url.searchParams.get('workspace_id'),`eq.${workspace}`);
   assert.equal(url.searchParams.get('external_event_id'),'eq.wamid.synthetic');
   return Response.json({id:message,conversation_id:conversation,sent_at:messageSentAt,direction:'incoming',message_type:'text',metadata:{}});
  }
  if(path.endsWith('/orkto_wia_actions')&&wiaActionFails)return Response.json({message:'fixture unavailable'},{status:503});
  if(['/orkto_wia_runs','/orkto_wia_actions','/orkto_wia_events'].some(table=>path.endsWith(table)))return new Response(null,{status:204});
  if(path.endsWith('/orkto_conversations')){assert.equal(url.searchParams.get('workspace_id'),`eq.${workspace}`);return Response.json({contact_phone:recipient});}
  throw new Error('Unexpected fixture request');
 };
 await import('../supabase/functions/orkto-meta-webhook/index.ts');
});
after(()=>{globalThis.fetch=originalFetch;globalThis.Deno=originalDeno;});
function reset(){claim='CLAIMED';ingest=[{decision:'APPLIED',conversation_id:conversation,message_id:message}];recipient='5511999990000';finishFails=false;finishFalse=false;sendMissing=false;wiaActionFails=false;serviceMode='manual';humanTakeover=false;messageSentAt=new Date(Date.now()-5_000).toISOString();calls.length=0;}
function request(kind:'message'|'status'|'image'|'image_caption'='message',valid=true){
 const timestamp=String(Math.floor(Date.parse(messageSentAt)/1000));
 const value={metadata:{phone_number_id:'123456789'},...(kind==='status'?{statuses:[{id:'wamid.synthetic',status:'delivered',timestamp,recipient_id:'5511999990000'}]}:
  {messages:[{id:'wamid.synthetic',from:'5511999990000',timestamp,type:kind.startsWith('image')?'image':'text',text:{body:'Synthetic inbound evidence'},
   ...(kind==='image_caption'?{image:{id:'media.synthetic',mime_type:'image/jpeg',sha256:'abc',caption:'Foto do orçamento'}}:{})}]})};
 const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'987654321',changes:[{field:'messages',value}]}]});
 return new Request('https://fixture.invalid/webhook',{method:'POST',body,headers:{'x-hub-signature-256':valid?'sha256='+createHmac('sha256',secret).update(body).digest('hex'):'invalid'}});
}
test('official handler rejects unsigned input before database access',async()=>{reset();assert.equal((await handler(request('message',false))).status,401);assert.equal(calls.length,0);});
test('official handler acknowledges only persisted ingest decisions',async()=>{
 reset();assert.equal((await handler(request())).status,200);
 for(const invalid of [[],null,[{decision:'CONNECTION_NOT_FOUND'}],[{decision:'APPLIED'}]]){
  reset();ingest=invalid;assert.equal((await handler(request())).status,503);
  assert.equal(calls.at(-1)?.body.p_status,'failed');
 }
});
test('in-progress claims request retry rather than acknowledging unfinished work',async()=>{
 for(const kind of ['message','status'] as const){reset();claim='IN_PROGRESS';assert.equal((await handler(request(kind))).status,503);assert.equal(calls.length,1);}
 reset();claim='DUPLICATE';assert.equal((await handler(request())).status,200);assert.equal(calls.length,2);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_wia_actions')),false);
});
test('receipt recipient mismatch cannot update another conversation delivery',async()=>{
 reset();recipient='5511888880000';assert.equal((await handler(request('status'))).status,200);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_record_meta_receipt')),false);
 assert.equal(calls.at(-1)?.body.p_failure_category,'recipient_mismatch');
 reset();assert.equal((await handler(request('status'))).status,200);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_record_meta_receipt')),true);
});
test('unsupported content persists an explicit marker and retries on failed persistence',async()=>{
 reset();assert.equal((await handler(request('image'))).status,200);
 const ingestCall=calls.find(call=>call.path.endsWith('/orkto_ingest_meta_unsupported_message'));
 assert.equal(ingestCall?.body.p_message_type,'image');assert.equal(ingestCall?.body.p_text,undefined);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_finish_meta_webhook_event')),false);
 reset();ingest=[];assert.equal((await handler(request('image'))).status,503);
 reset();finishFalse=true;assert.equal((await handler(request('status'))).status,503);
 reset();finishFails=true;assert.equal((await handler(request('status'))).status,503);
});
test('assisted inbound text creates one auditable WIA review without sending externally',async()=>{
 reset();serviceMode='assisted';assert.equal((await handler(request())).status,200);
 const run=calls.find(call=>call.path.endsWith('/orkto_wia_runs'))?.body;
 const action=calls.find(call=>call.path.endsWith('/orkto_wia_actions'))?.body;
 const event=calls.find(call=>call.path.endsWith('/orkto_wia_events'))?.body;
 assert.equal(run?.provider,'none');assert.equal(run?.status,'succeeded');assert.equal(run?.user_id,null);
 assert.equal(action?.action_type,'request_approval');assert.equal(action?.status,'awaiting_approval');
 assert.equal(action?.requires_approval,true);assert.equal(action?.payload?.channel,'whatsapp');
 assert.equal(action?.approval_expires_at,action?.payload?.serviceWindowEndsAt);
 assert.equal(action?.payload?.conversationId,conversation);assert.equal(action?.payload?.incomingMessageId,message);
 assert.doesNotMatch(action?.payload?.messageDraft||'',/Synthetic inbound evidence/);
 assert.equal(event?.event_type,'wia.whatsapp_reply.prepared');assert.equal(event?.source,'channel');
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_channel_send_requests')),false);
});
test('automatic WIA draft respects manual mode, human takeover, unsupported content, and the 24-hour window',async()=>{
 for(const setup of [
  ()=>{serviceMode='manual';},
  ()=>{serviceMode='assisted';humanTakeover=true;},
  ()=>{serviceMode='controlled';messageSentAt=new Date(Date.now()-24*60*60*1000-1_000).toISOString();},
 ]){
  reset();setup();assert.equal((await handler(request())).status,200);
  assert.equal(calls.some(call=>call.path.endsWith('/orkto_wia_actions')),false);
 }
 reset();serviceMode='assisted';assert.equal((await handler(request('image'))).status,200);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_wia_actions')),false);
});
test('duplicate inbound delivery can finish an earlier WIA persistence retry idempotently',async()=>{
 reset();claim='DUPLICATE';serviceMode='controlled';assert.equal((await handler(request())).status,200);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_ingest_meta_text_message')),false);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_wia_actions')),true);
});
test('a failed WIA review write returns retryable status and succeeds on provider redelivery',async()=>{
 reset();serviceMode='assisted';wiaActionFails=true;
 assert.equal((await handler(request())).status,503);
 const firstAction=calls.find(call=>call.path.endsWith('/orkto_wia_actions'))?.body;
 assert.equal(calls.findIndex(call=>call.path.endsWith('/orkto_wia_runs'))<calls.findIndex(call=>call.path.endsWith('/orkto_wia_actions')),true);
 claim='DUPLICATE';wiaActionFails=false;calls.length=0;
 assert.equal((await handler(request())).status,200);
 const retriedAction=calls.find(call=>call.path.endsWith('/orkto_wia_actions'))?.body;
 assert.equal(retriedAction?.id,firstAction?.id);assert.equal(retriedAction?.idempotency_key,firstAction?.idempotency_key);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_ingest_meta_text_message')),false);
});
test('receipt preceding send acknowledgement remains retryable and never loses delivery proof',async()=>{
 reset();sendMissing=true;assert.equal((await handler(request('status'))).status,503);
 assert.equal(calls.at(-1)?.body.p_failure_category,'send_reference_pending');
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_record_meta_receipt')),false);
 reset();assert.equal((await handler(request('status'))).status,200);
});

test('media with caption keeps the unsupported marker and stores the media reference and caption',async()=>{
 reset();assert.equal((await handler(request('image_caption'))).status,200);
 const patch=calls.find(call=>call.path.endsWith('/orkto_messages')&&call.body?.metadata);
 assert.equal(patch?.body.metadata.content_state,'unsupported');
 assert.deepEqual(patch?.body.metadata.media,{media_id:'media.synthetic',mime_type:'image/jpeg',filename:null,sha256:'abc',caption:'Foto do orçamento'});
 assert.match(patch?.body.content,/Legenda: Foto do orçamento$/);
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_finish_meta_webhook_event')),false);
});

function typedRequest(message:Record<string,unknown>){
 const timestamp=String(Math.floor(Date.parse(messageSentAt)/1000));
 const value={metadata:{phone_number_id:'123456789'},messages:[{id:'wamid.synthetic',from:'5511999990000',timestamp,...message}]};
 const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'987654321',changes:[{field:'messages',value}]}]});
 return new Request('https://fixture.invalid/webhook',{method:'POST',body,headers:{'x-hub-signature-256':'sha256='+createHmac('sha256',secret).update(body).digest('hex')}});
}

test('button and list replies are stored as readable text, tagged with the original type, and get a WIA review',async()=>{
 reset();serviceMode='assisted';
 assert.equal((await handler(typedRequest({type:'interactive',interactive:{type:'list_reply',list_reply:{id:'opt-2',title:'Instalação',description:'Sábado de manhã'}}}))).status,200);
 const ingest=calls.find(call=>call.path.endsWith('/orkto_ingest_meta_text_message'));
 assert.equal(ingest?.body.p_text,'Opção escolhida: Instalação (Sábado de manhã)');
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_ingest_meta_unsupported_message')),false);
 const tag=calls.find(call=>call.path.endsWith('/orkto_messages')&&call.body?.metadata);
 assert.equal(tag?.body.metadata.provider_message_type,'interactive');
 assert.ok(calls.some(call=>call.path.endsWith('/orkto_wia_actions')));
});

test('a reaction is stored as text but never prepares a reply draft',async()=>{
 reset();serviceMode='assisted';
 assert.equal((await handler(typedRequest({type:'reaction',reaction:{message_id:'wamid.out',emoji:'👍'}}))).status,200);
 assert.equal(calls.find(call=>call.path.endsWith('/orkto_ingest_meta_text_message'))?.body.p_text,'Reagiu com 👍 a uma mensagem.');
 assert.equal(calls.some(call=>call.path.endsWith('/orkto_wia_actions')),false);
});

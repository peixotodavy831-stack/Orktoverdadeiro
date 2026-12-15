import test from 'node:test';
import assert from 'node:assert/strict';
import {sendMetaMedia,metaOutboundMediaKind,metaOutboundMediaContent,MetaSendError,META_OUTBOUND_MAX_BYTES} from '../supabase/functions/orkto-core-mutations/_shared/meta-send.ts';
import {loadRecentConversationMessages} from '../supabase/functions/orkto-core-mutations/_shared/wia-context.ts';
import {whatsappOutboundFileProblem,bytesToBase64,wiaReplyDraftText,WHATSAPP_OUTBOUND_ACCEPT} from '../src/product/whatsapp-media.ts';

const base={phoneNumberId:'1234567890',recipient:'5511999990000',accessToken:'server-token',graphVersion:'v25.0',
 mimeType:'image/jpeg',filename:'foto.jpg',bytes:new Uint8Array([1,2,3]),caption:'Segue a foto'};
function fake(responses:Response[]){
 const calls:Array<{url:string;init:RequestInit}>=[];
 const send=(async(url:RequestInfo|URL,init:RequestInit={})=>{calls.push({url:String(url),init});
  const next=responses.shift();if(!next)throw new Error('unexpected call');return next;}) as typeof fetch;
 return{send,calls};
}

test('media send uploads to the phone number media endpoint, then sends the media id with caption',async()=>{
 const {send,calls}=fake([Response.json({id:'media-1'}),Response.json({messages:[{id:'wamid.out'}]})]);
 const result=await sendMetaMedia(base,send);
 assert.equal(result.externalMessageId,'wamid.out');assert.equal(result.mediaId,'media-1');assert.equal(result.kind,'image');
 assert.equal(calls[0].url,'https://graph.facebook.com/v25.0/1234567890/media');
 const form=calls[0].init.body as FormData;
 assert.equal(form.get('messaging_product'),'whatsapp');assert.equal(form.get('type'),'image/jpeg');
 assert.equal((form.get('file') as File).name,'foto.jpg');
 assert.equal(calls[1].url,'https://graph.facebook.com/v25.0/1234567890/messages');
 assert.deepEqual(JSON.parse(String(calls[1].init.body)),{messaging_product:'whatsapp',recipient_type:'individual',
  to:'5511999990000',type:'image',image:{id:'media-1',caption:'Segue a foto'}});
});

test('documents carry the filename; audio never carries a caption',async()=>{
 const doc=fake([Response.json({id:'m2'}),Response.json({messages:[{id:'w2'}]})]);
 await sendMetaMedia({...base,mimeType:'application/pdf',filename:'orcamento.pdf'},doc.send);
 assert.deepEqual(JSON.parse(String(doc.calls[1].init.body)).document,{id:'m2',caption:'Segue a foto',filename:'orcamento.pdf'});
 const audio=fake([Response.json({id:'m3'}),Response.json({messages:[{id:'w3'}]})]);
 await sendMetaMedia({...base,mimeType:'audio/ogg',filename:'audio.ogg'},audio.send);
 assert.deepEqual(JSON.parse(String(audio.calls[1].init.body)).audio,{id:'m3'});
});

test('invalid files are refused before any provider call',async()=>{
 for(const input of [{...base,mimeType:'text/html'},{...base,bytes:new Uint8Array()},{...base,bytes:new Uint8Array(META_OUTBOUND_MAX_BYTES+1)},
  {...base,caption:'x'.repeat(1025)},{...base,recipient:'abc'}]){
  const {send,calls}=fake([]);
  await assert.rejects(sendMetaMedia(input,send),(e:unknown)=>e instanceof MetaSendError&&e.category==='invalid_request');
  assert.equal(calls.length,0);
 }
});

test('upload failures are classified and never reach the messages endpoint',async()=>{
 for(const [status,category] of [[401,'authentication'],[429,'rate_limit'],[500,'provider_transient'],[400,'invalid_request']] as const){
  const {send,calls}=fake([Response.json({error:{code:1}},{status})]);
  await assert.rejects(sendMetaMedia(base,send),(e:unknown)=>e instanceof MetaSendError&&e.category===category);
  assert.equal(calls.length,1);
 }
 const noId=fake([Response.json({})]);
 await assert.rejects(sendMetaMedia(base,noId.send),(e:unknown)=>e instanceof MetaSendError&&e.category==='provider_transient');
});

test('outbound kinds, conversation text and the browser allowlist agree with the server',()=>{
 assert.equal(metaOutboundMediaKind('image/png'),'image');assert.equal(metaOutboundMediaKind('video/mp4'),'video');
 assert.equal(metaOutboundMediaKind('image/webp'),null);assert.equal(metaOutboundMediaKind('toString'),null);
 for(const mime of WHATSAPP_OUTBOUND_ACCEPT)assert.ok(metaOutboundMediaKind(mime),mime);
 assert.equal(metaOutboundMediaContent('document','a.pdf','Veja'),'Documento enviado: a.pdf\nVeja');
 assert.equal(metaOutboundMediaContent('image','f.jpg',null),'Imagem enviada: f.jpg');
 assert.equal(whatsappOutboundFileProblem({type:'image/jpeg',size:10}),null);
 assert.match(whatsappOutboundFileProblem({type:'image/heic',size:10})!,/não aceita/);
 assert.match(whatsappOutboundFileProblem({type:'image/jpeg',size:6*1024*1024})!,/5 MB/);
 assert.equal(bytesToBase64(new Uint8Array([0,255,10])),'AP8K');
});

test('WIA reply draft strips the review prefix and rejects non-text',()=>{
 assert.equal(wiaReplyDraftText('Rascunho para revisão — nenhuma ação foi executada.\n\nOlá, Ana!'),'Olá, Ana!');
 assert.equal(wiaReplyDraftText('  Oi!  '),'Oi!');assert.equal(wiaReplyDraftText(null),'');
});

test('recent conversation messages are workspace-scoped, ordered, labelled and bounded',async()=>{
 const filters:Array<[string,unknown]>=[];
 const rows=[{id:'3',direction:'outgoing',content:'Posso ajudar?',sent_at:'2026-12-15T10:02:00Z'},
  {id:'2',direction:'incoming',content:'x'.repeat(900),sent_at:'2026-12-15T10:01:00Z'},
  {id:'1',direction:'incoming',content:'  ',sent_at:'2026-12-15T10:00:00Z'}];
 const query:any={select:()=>query,eq:(k:string,v:unknown)=>{filters.push([k,v]);return query;},in:(k:string,v:unknown)=>{filters.push([k,v]);return query;},
  order:()=>query,limit:async()=>({data:rows,error:null})};
 const db={from:(table:string)=>{assert.equal(table,'orkto_messages');return query;}};
 const result=await loadRecentConversationMessages(db,'ws-1','conv-1');
 assert.deepEqual(filters,[['workspace_id','ws-1'],['conversation_id','conv-1'],['direction',['incoming','outgoing']]]);
 assert.equal(result.length,2);
 assert.equal(result[0].from,'cliente');assert.equal(result[0].text.length,600);
 assert.deepEqual(result[1],{from:'empresa',text:'Posso ajudar?',at:'2026-12-15T10:02:00Z'});
});

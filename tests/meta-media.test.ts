import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadMetaMedia,metaMediaHostAllowed,MetaMediaError,bytesToBase64} from '../supabase/functions/orkto-core-mutations/_shared/meta-media.ts';
import {markMetaMessageRead} from '../supabase/functions/orkto-core-mutations/_shared/meta-send.ts';
import {whatsappMediaReference,whatsappMediaKind,whatsappMediaLabel,whatsappMediaContent} from '../src/product/whatsapp-media.ts';

const input={mediaId:'1234567890',accessToken:'server-token',graphVersion:'v25.0'};
function fake(routes:Record<string,()=>Response>){
 const calls:Array<{url:string;init:RequestInit}>=[];
 const send=(async(url:RequestInfo|URL,init:RequestInit={})=>{calls.push({url:String(url),init});
  const route=routes[String(url)];if(!route)throw new Error(`unexpected ${url}`);return route();}) as typeof fetch;
 return{send,calls};
}

test('media download resolves metadata on Graph and fetches the file from the Meta CDN with the token',async()=>{
 const {send,calls}=fake({
  'https://graph.facebook.com/v25.0/1234567890':()=>Response.json({url:'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1',mime_type:'image/jpeg',file_size:3}),
  'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1':()=>new Response(new Uint8Array([1,2,3])),
 });
 const file=await downloadMetaMedia(input,send);
 assert.equal(file.mimeType,'image/jpeg');assert.equal(file.size,3);assert.deepEqual([...file.bytes],[1,2,3]);
 assert.equal(calls.length,2);
 for(const call of calls){assert.equal((call.init.headers as Record<string,string>).authorization,'Bearer server-token');assert.equal(call.init.redirect,'error');}
});

test('the token is never sent to a host outside the Meta CDN',async()=>{
 const {send,calls}=fake({'https://graph.facebook.com/v25.0/1234567890':()=>Response.json({url:'https://evil.example/x',mime_type:'image/jpeg'})});
 await assert.rejects(downloadMetaMedia(input,send),(e:unknown)=>e instanceof MetaMediaError&&e.category==='invalid_response');
 assert.equal(calls.length,1);
 assert.equal(metaMediaHostAllowed('https://lookaside.fbsbx.com/a')?.hostname,'lookaside.fbsbx.com');
 for(const bad of ['http://lookaside.fbsbx.com/a','https://fbsbx.com.evil.example/a','https://user:p@lookaside.fbsbx.com/a','https://lookaside.fbsbx.com:8443/a',42])
  assert.equal(metaMediaHostAllowed(bad),null);
});

test('size limits apply to the declared size and to the streamed bytes',async()=>{
 const declared=fake({'https://graph.facebook.com/v25.0/1234567890':()=>Response.json({url:'https://lookaside.fbsbx.com/a',file_size:999})});
 await assert.rejects(downloadMetaMedia({...input,maxBytes:10},declared.send),(e:unknown)=>e instanceof MetaMediaError&&e.category==='too_large');
 assert.equal(declared.calls.length,1);
 const streamed=fake({'https://graph.facebook.com/v25.0/1234567890':()=>Response.json({url:'https://lookaside.fbsbx.com/a'}),
  'https://lookaside.fbsbx.com/a':()=>new Response(new Uint8Array(11))});
 await assert.rejects(downloadMetaMedia({...input,maxBytes:10},streamed.send),(e:unknown)=>e instanceof MetaMediaError&&e.category==='too_large');
});

test('provider failures are classified; expired media reads as not_found',async()=>{
 for(const [status,category] of [[404,'not_found'],[401,'authentication'],[500,'provider_unavailable']] as const){
  const {send}=fake({'https://graph.facebook.com/v25.0/1234567890':()=>new Response('{}',{status})});
  await assert.rejects(downloadMetaMedia(input,send),(e:unknown)=>e instanceof MetaMediaError&&e.category===category);
 }
 await assert.rejects(downloadMetaMedia({...input,mediaId:'../me'},fake({}).send),MetaMediaError);
});

test('unknown mime types are served as binary and base64 encoding round-trips',async()=>{
 const {send}=fake({'https://graph.facebook.com/v25.0/1234567890':()=>Response.json({url:'https://lookaside.fbsbx.com/a',mime_type:'text/html<script>'}),
  'https://lookaside.fbsbx.com/a':()=>new Response('hi')});
 assert.equal((await downloadMetaMedia(input,send)).mimeType,'application/octet-stream');
 assert.equal(Buffer.from(bytesToBase64(new Uint8Array([0,255,10])),'base64').toString('hex'),'00ff0a');
});

test('mark as read posts the read status and never throws',async()=>{
 const ok=fake({'https://graph.facebook.com/v25.0/1234567890/messages':()=>Response.json({success:true})});
 assert.equal(await markMetaMessageRead({phoneNumberId:'1234567890',messageId:'wamid.in',accessToken:'t',graphVersion:'v25.0'},ok.send),true);
 assert.deepEqual(JSON.parse(String(ok.calls[0].init.body)),{messaging_product:'whatsapp',status:'read',message_id:'wamid.in'});
 const failing=(async()=>{throw new Error('offline')}) as typeof fetch;
 assert.equal(await markMetaMessageRead({phoneNumberId:'1234567890',messageId:'wamid.in',accessToken:'t',graphVersion:'v25.0'},failing),false);
 assert.equal(await markMetaMessageRead({phoneNumberId:'bad',messageId:'wamid.in',accessToken:'t',graphVersion:'v25.0'},ok.send),false);
});

test('inbox media helpers read only valid references and pick the right player',()=>{
 assert.equal(whatsappMediaReference({media:{mime_type:'image/png'}}),null);
 assert.deepEqual(whatsappMediaReference({media:{media_id:'m1',mime_type:'audio/ogg; codecs=opus',filename:null,caption:' '}}),
  {media_id:'m1',mime_type:'audio/ogg; codecs=opus',filename:null,caption:null});
 assert.equal(whatsappMediaKind('audio/ogg; codecs=opus'),'audio');
 assert.equal(whatsappMediaKind('image/webp','sticker'),'image');
 assert.equal(whatsappMediaKind('application/pdf','document'),'document');
 assert.equal(whatsappMediaLabel('document','orcamento.pdf'),'Baixar orcamento.pdf');
 assert.equal(whatsappMediaContent('Imagem recebida no WhatsApp. O conteúdo não foi processado pela ORKTO. Solicite uma descrição em texto.\nLegenda: Sala'),
  'Imagem recebida no WhatsApp.\nLegenda: Sala');
});

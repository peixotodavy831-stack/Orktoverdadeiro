import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import {MetaSendError,sendMetaText,sendMetaTemplate,metaServiceWindowOpen,metaTemplateConfig,metaSendPlan} from '../supabase/functions/orkto-core-mutations/_shared/meta-send.ts';

const input={phoneNumberId:'1234567890',recipient:'5511999990000',content:'Olá',accessToken:'server-token',graphVersion:'v25.0'};
const env=(values:Record<string,string|undefined>)=>({get:(name:string)=>values[name]});

test('Meta text send uses the fixed Graph host and returns only provider acceptance',async()=>{
  let captured:{url:string;init?:RequestInit}|null=null;
  const send:typeof fetch=async(url,init)=>{captured={url:String(url),init};return Response.json({messages:[{id:'wamid.accepted'}]})};
  const result=await sendMetaText(input,send);
  assert.equal(result.externalMessageId,'wamid.accepted');
  assert.equal(captured?.url,'https://graph.facebook.com/v25.0/1234567890/messages');
  const body=JSON.parse(String(captured?.init?.body));
  assert.deepEqual(body,{messaging_product:'whatsapp',recipient_type:'individual',to:'5511999990000',type:'text',text:{preview_url:false,body:'Olá'}});
  assert.equal((captured?.init?.headers as Record<string,string>).authorization,'Bearer server-token');
});

test('Meta text send classifies confirmed failures and keeps network ambiguity unretryable',async()=>{
  await assert.rejects(sendMetaText(input,async()=>Response.json({error:{code:190}},{status:400})),(error:unknown)=>error instanceof MetaSendError&&error.category==='authentication');
  await assert.rejects(sendMetaText(input,async()=>Response.json({error:{}},{status:401})),(error:unknown)=>error instanceof MetaSendError&&error.category==='authentication');
  await assert.rejects(sendMetaText(input,async()=>Response.json({error:{}},{status:429,headers:{'retry-after':'30'}})),(error:unknown)=>error instanceof MetaSendError&&error.category==='rate_limit'&&error.retryAfterMs===30000);
  await assert.rejects(sendMetaText(input,async()=>{throw new Error('network')}),(error:unknown)=>error instanceof MetaSendError&&error.category==='outcome_unknown');
  await assert.rejects(sendMetaText(input,async()=>Response.json({messages:[]})),(error:unknown)=>error instanceof MetaSendError&&error.category==='outcome_unknown');
});

test('Meta service window excludes future, missing and exactly expired timestamps',()=>{
 const now=Date.parse('2026-10-26T12:00:00Z');
 assert.equal(metaServiceWindowOpen('2026-10-26T11:59:59Z',now),true);
 for(const at of [null,'invalid','2026-10-26T12:00:01Z','2026-10-25T12:00:00Z','2026-10-24T12:00:00Z'])assert.equal(metaServiceWindowOpen(at,now),false);
});

test('Meta template send uses the approved-template payload instead of free text',async()=>{
  let captured:{url:string;init?:RequestInit}|null=null;
  const send:typeof fetch=async(url,init)=>{captured={url:String(url),init};return Response.json({messages:[{id:'wamid.template'}]})};
  const result=await sendMetaTemplate({phoneNumberId:'1234567890',recipient:'5511999990000',
    template:{name:'primeiro_contato',language:'pt_BR',parameters:['Sua proposta está pronta']},
    accessToken:'server-token',graphVersion:'v25.0'},send);
  assert.equal(result.externalMessageId,'wamid.template');
  assert.equal(captured?.url,'https://graph.facebook.com/v25.0/1234567890/messages');
  const body=JSON.parse(String(captured?.init?.body));
  assert.deepEqual(body,{messaging_product:'whatsapp',recipient_type:'individual',to:'5511999990000',
    type:'template',template:{name:'primeiro_contato',language:{code:'pt_BR'},
      components:[{type:'body',parameters:[{type:'text',text:'Sua proposta está pronta'}]}]}});
  assert.equal((captured?.init?.headers as Record<string,string>).authorization,'Bearer server-token');
});

test('Meta template without placeholders omits components and still never claims delivery',async()=>{
  let body:any=null;
  const send:typeof fetch=async(_url,init)=>{body=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.ok'}]})};
  await sendMetaTemplate({phoneNumberId:'1234567890',recipient:'5511999990000',
    template:{name:'lembrar_cliente',language:'en_US',parameters:[]},accessToken:'server-token',graphVersion:'v25.0'},send);
  assert.deepEqual(body.template,{name:'lembrar_cliente',language:{code:'en_US'}});
  assert.equal('components' in body.template,false);
  await assert.rejects(sendMetaTemplate({phoneNumberId:'1234567890',recipient:'5511999990000',
    template:{name:'lembrar_cliente',language:'en_US',parameters:[]},accessToken:'server-token',graphVersion:'v25.0'},
    async()=>Response.json({messages:[]})),(error:unknown)=>error instanceof MetaSendError&&error.category==='outcome_unknown');
});

test('Meta template send classifies failures and refuses malformed templates before transport',async()=>{
  const template={name:'primeiro_contato',language:'pt_BR',parameters:['Olá']};
  const base={phoneNumberId:'1234567890',recipient:'5511999990000',template,accessToken:'server-token',graphVersion:'v25.0'};
  await assert.rejects(sendMetaTemplate(base,async()=>Response.json({error:{}},{status:401})),
    (error:unknown)=>error instanceof MetaSendError&&error.category==='authentication');
  await assert.rejects(sendMetaTemplate(base,async()=>Response.json({error:{}},{status:429,headers:{'retry-after':'30'}})),
    (error:unknown)=>error instanceof MetaSendError&&error.category==='rate_limit'&&error.retryAfterMs===30000);
  await assert.rejects(sendMetaTemplate(base,async()=>{throw new Error('network')}),
    (error:unknown)=>error instanceof MetaSendError&&error.category==='outcome_unknown');
  let transportCalls=0;
  const neverSend:typeof fetch=async()=>{transportCalls+=1;return Response.json({messages:[{id:'x'}]})};
  for(const bad of [{...base,template:{...template,name:'Primeiro Contato'}},{...base,template:{...template,name:'ab'}},
    {...base,template:{...template,language:'pt-br'}},{...base,template:{...template,parameters:Array.from({length:11},()=>'x')}}])
    await assert.rejects(sendMetaTemplate(bad,neverSend),(error:unknown)=>error instanceof MetaSendError&&error.category==='invalid_request');
  assert.equal(transportCalls,0,'malformed templates never reach the provider');
});

test('Template configuration is server-only, explicit and fails closed',()=>{
  assert.equal(metaTemplateConfig(env({})),null,'no name means no template send');
  assert.deepEqual(metaTemplateConfig(env({META_TEMPLATE_NAME:'primeiro_contato'})),
    {name:'primeiro_contato',language:'pt_BR',paramMode:'content'});
  assert.deepEqual(metaTemplateConfig(env({META_TEMPLATE_NAME:'primeiro_contato',META_TEMPLATE_LANGUAGE:'en_US',
    META_TEMPLATE_PARAM_MODE:'none'})),{name:'primeiro_contato',language:'en_US',paramMode:'none'});
  for(const values of [
    {META_TEMPLATE_NAME:'Primeiro Contato'},{META_TEMPLATE_NAME:'ab'},{META_TEMPLATE_NAME:'x y'},
    {META_TEMPLATE_NAME:'ok_name',META_TEMPLATE_LANGUAGE:'pt-br'},
    {META_TEMPLATE_NAME:'ok_name',META_TEMPLATE_PARAM_MODE:'maybe'},
  ])assert.equal(metaTemplateConfig(env(values)),null,JSON.stringify(values));
});

test('Closed service window plans template or explicit block, never free text',()=>{
  const now=Date.parse('2026-10-26T12:00:00Z');
  const closed='2026-10-24T12:00:00Z';
  assert.deepEqual(metaSendPlan(null,env({}),now),{mode:'blocked'},'first contact has no window');
  assert.deepEqual(metaSendPlan(closed,env({}),now),{mode:'blocked'},'closed window without template is refused');
  const planned=metaSendPlan(closed,env({META_TEMPLATE_NAME:'primeiro_contato'}),now);
  assert.equal(planned.mode,'template');
  if(planned.mode==='template')assert.equal(planned.template.name,'primeiro_contato');
  assert.deepEqual(metaSendPlan('2026-10-26T11:59:59Z',env({META_TEMPLATE_NAME:'primeiro_contato'}),now),
    {mode:'text'},'open window keeps free text even with a template configured');
});

test('SEND_WHATSAPP_MESSAGE keeps ledger/idempotency order and server-only template configuration',async()=>{
  const source=await readFile(resolve('supabase/functions/orkto-core-mutations/index.ts'),'utf8');
  const start=source.indexOf("command === 'SEND_WHATSAPP_MESSAGE'",source.indexOf('membership.status'));
  const end=source.indexOf("if (command === 'PREPARE_WIA_REQUEST'",start);
  assert.ok(start>0&&end>start,'send route located');
  const route=source.slice(start,end);
  assert.match(route,/metaSendPlan\(/);
  assert.match(route,/WHATSAPP_TEMPLATE_REQUIRED/);
  assert.match(route,/sendMetaTemplate\(/);
  assert.doesNotMatch(route,/VITE_/,'template setup never comes from VITE_*');
  assert.ok(route.indexOf('WHATSAPP_TEMPLATE_REQUIRED')<route.indexOf('orkto_reserve_meta_send'),
    'a blocked send returns before any ledger reservation');
  assert.ok(route.indexOf('orkto_reserve_meta_send')<route.indexOf('sendMetaText'),'text send stays behind idempotent reservation');
  assert.ok(route.indexOf('orkto_reserve_meta_send')<route.indexOf('sendMetaTemplate'),'template send stays behind idempotent reservation');
  assert.match(route,/orkto_accept_meta_send/);
});


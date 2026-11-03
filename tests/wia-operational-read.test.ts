import test from 'node:test';
import assert from 'node:assert/strict';
import {readOperationalT0} from '../supabase/functions/orkto-core-mutations/_shared/wia-operational-read.ts';
import {routeT0Request} from '../supabase/functions/orkto-core-mutations/_shared/wia-t0.ts';
import {executeTrustedT0} from '../supabase/functions/orkto-core-mutations/_shared/wia-trusted.ts';
import {prepareTrustedRequest} from '../supabase/functions/orkto-core-mutations/_shared/wia-request.ts';
import {SupabaseT0DataSource,createT0ToolRegistry} from '../backend/wiaos/t0-tools.js';
import {decideWithWia} from '../backend/wiaos/wia-service.js';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const dealId='12345678-1234-4123-8123-123456789012';
const now=new Date('2026-11-03T12:00:00Z');
function dbFor(tables:Record<string,any[]>,fail=false){
  const observations:Array<{table:string;filters:Array<[string,string,unknown]>}>=[];
  return {observations,from(table:string){
    const filters:Array<[string,string,unknown]>=[],orders:Array<[string,boolean]>=[];let cap=Infinity,single=false;
    observations.push({table,filters});
    const query:any={select(){return query;},eq(k:string,v:unknown){filters.push(['eq',k,v]);return query;},
      is(k:string,v:unknown){filters.push(['eq',k,v]);return query;},in(k:string,v:unknown[]){filters.push(['in',k,v]);return query;},
      lte(k:string,v:string){filters.push(['lte',k,v]);return query;},
      gte(k:string,v:string){filters.push(['gte',k,v]);return query;},
      or(value:string){filters.push(['retention','retention_expires_at',value.split('.gt.')[1]]);return query;},
      order(k:string,{ascending}:{ascending:boolean}){orders.push([k,ascending]);return query;},
      limit(n:number){cap=n;return query;},maybeSingle(){single=true;return query;},
      then(resolve:any){
        let found=(tables[table]||[]).filter(row=>filters.every(([op,k,v])=>op==='eq'?row[k]===v:op==='in'?(v as any[]).includes(row[k]):op==='lte'?row[k]!=null&&row[k]<=v!:op==='gte'?row[k]!=null&&row[k]>=v!:row[k]==null||row[k]>v!));
        found=found.slice().sort((a,b)=>{for(const[k,asc]of orders){const cmp=String(a[k]??'').localeCompare(String(b[k]??''));if(cmp)return asc?cmp:-cmp;}return 0;}).slice(0,cap);
        return Promise.resolve({data:single?found[0]??null:found,error:fail?{message:'private database diagnostic'}:null}).then(resolve);
      }};return query;
  }};
}
const quote=(id:string,extra:any={})=>({id,workspace_id:A,quote_number:id,status:'sent',sent_at:'2026-11-01T12:00:00Z',approved_at:null,rejected_at:null,archived_at:null,retention_expires_at:null,...extra});
test('mission phrasing routes deterministically without guessing customer or deal identity',()=>{
  assert.equal(routeT0Request('Quais propostas estão aguardando resposta?')?.name,'get_awaiting_quotes');
  assert.equal(routeT0Request('Quais clientes precisam de acompanhamento?')?.name,'get_followup_tasks');
  assert.equal(routeT0Request('Quais oportunidades estão próximas do fechamento?')?.name,'get_closing_deals');
  assert.match(routeT0Request('Mostre o que aconteceu com este negócio.')?.clarification||'',/ID do negócio/);
  assert.deepEqual(routeT0Request(`Histórico do negócio ${dealId}`)?.input,{dealId});
  assert.deepEqual(routeT0Request(`Qual risco do cliente ${dealId}`)?.input,{customerId:dealId});
  assert.equal(routeT0Request('Prepare uma resposta para o follow-up do cliente'),null);
});
test('awaiting responses exclude unsent, foreign, decided, archived, future and expired proposals',async()=>{
  const db=dbFor({quotes:[quote('valid'),quote('foreign',{workspace_id:B}),quote('draft',{sent_at:null}),
    quote('approved',{approved_at:now.toISOString()}),quote('rejected',{rejected_at:now.toISOString()}),
    quote('archive',{archived_at:now.toISOString()}),quote('future',{sent_at:'2027-01-01'}),quote('expired',{retention_expires_at:'2026-01-01'})]});
  const r=await readOperationalT0(db,A,'get_awaiting_quotes',{},now);
  assert.deepEqual(r.sourceIds,['quote:valid']);assert.match(r.message,/valid/);assert.doesNotMatch(r.message,/foreign|draft|archive|expired/);
  assert.equal(r.truncated,false);assert.ok(db.observations.every(q=>q.filters.some(f=>f[1]==='workspace_id'&&f[2]===A)));
});
test('tasks are a dated recorded follow-up list, not a claim that every customer requires contact',async()=>{
  const task={id:'due',workspace_id:A,title:'Revisar',status:'open',completed_at:null,due_at:'2026-11-02T12:00:00Z',customer_ref:'customer-1'};
  const db=dbFor({orkto_tasks:[task,{...task,id:'other',workspace_id:B},{...task,id:'done',status:'completed'},
    {...task,id:'inconsistent',completed_at:now.toISOString()},{...task,id:'later',due_at:'2027-01-01'},{...task,id:'undated',due_at:null}]});
  const r=await readOperationalT0(db,A,'get_followup_tasks',{},now);
  assert.deepEqual(r.sourceIds,['task:due']);assert.match(r.message,/conforme tarefas registradas/);assert.match(r.message,/customer-1/);
});
test('closing candidates mean open negotiation stage, never a predicted sale or received revenue',async()=>{
  const deal={id:dealId,workspace_id:A,title:'Venda',status:'open',stage:'negotiation',expected_close_on:null,updated_at:now.toISOString()};
  const r=await readOperationalT0(dbFor({orkto_deals:[deal,{...deal,id:'won',status:'won'},{...deal,id:'foreign',workspace_id:B},{...deal,id:'new',stage:'new'}]}),A,'get_closing_deals',{},now);
  assert.deepEqual(r.sourceIds,[`deal:${dealId}`]);assert.match(r.message,/não garante fechamento/);assert.match(r.message,/não informada/);
});
test('deal history verifies ownership before reading events and scopes both queries',async()=>{
  const db=dbFor({orkto_deals:[{id:dealId,workspace_id:B}],orkto_wia_events:[{id:'secret',workspace_id:B,entity_ref:dealId,entity_type:'deal'}]});
  const missing=await readOperationalT0(db,A,'get_deal_history',{dealId},now);
  assert.deepEqual(missing.sourceIds,[]);assert.equal(db.observations.length,1);
  const owned=dbFor({orkto_deals:[{id:dealId,workspace_id:A,title:'Compra',status:'open',stage:'proposal'}],
    orkto_wia_events:[{id:'event-1',workspace_id:A,entity_type:'deal',entity_ref:dealId,event_type:'stage.changed',occurred_at:'2026-11-01'},
      {id:'foreign-event',workspace_id:B,entity_type:'deal',entity_ref:dealId},{id:'unrelated',workspace_id:A,entity_type:'quote',entity_ref:dealId}]});
  const found=await readOperationalT0(owned,A,'get_deal_history',{dealId},now);
  assert.deepEqual(found.sourceIds,[`deal:${dealId}`,'event:event-1']);assert.match(found.message,/stage.changed/);
  assert.ok(owned.observations.every(q=>q.filters.some(f=>f[1]==='workspace_id'&&f[2]===A)));
});
test('bounded ordered reads disclose partial coverage and never fabricate a complete count',async()=>{
  const r=await readOperationalT0(dbFor({quotes:Array.from({length:23},(_,i)=>quote(`id-${i}`))}),A,'get_awaiting_quotes',{},now);
  assert.equal(r.sourceIds.length,20);assert.equal(r.truncated,true);assert.match(r.message,/há mais resultados/);assert.doesNotMatch(r.message,/23 propostas/);
});
test('long persisted labels cannot overflow the 4000-character decision contract',async()=>{
  const tasks=Array.from({length:21},(_,i)=>({id:`task-${i}`,workspace_id:A,status:'open',completed_at:null,title:'x'.repeat(1000),customer_ref:'y'.repeat(1000),due_at:'2026-11-01'}));
  const r=await readOperationalT0(dbFor({orkto_tasks:tasks}),A,'get_followup_tasks',{},now);
  assert.ok(r.message.length<=4000);assert.equal(r.truncated,true);assert.match(r.message,/há mais resultados/);
});
test('invalid scope, malformed ID and data failures fail closed without raw diagnostics',async()=>{
  await assert.rejects(readOperationalT0(dbFor({}), 'invalid','get_closing_deals',{},now),/WIA_READ_SCOPE_INVALID/);
  await assert.rejects(readOperationalT0(dbFor({}),A,'get_deal_history',{dealId:'not-an-id'},now),/WIA_IDENTIFIER_REQUIRED/);
  await assert.rejects(readOperationalT0(dbFor({},true),A,'get_closing_deals',{},now),/^Error: WIA_QUERY_FAILED$/);
});
test('existing registry and Edge execute the same read; registry permission denies before querying',async()=>{
  const db=dbFor({quotes:[quote('visible')]});
  const registry=createT0ToolRegistry(new SupabaseT0DataSource(db as any));
  const tenant={userId:A,workspaceId:A,tenantId:A,role:'owner' as const};
  const result=await decideWithWia({message:'Quais propostas estão aguardando resposta?',context:{openQuotes:0,pendingValue:0,clients:0},sourceIds:[],toolRuntime:{registry,context:{tenant,traceId:'read-test',now}}});
  assert.equal(result.path,'t0');assert.equal(result.usage.provider,'none');assert.equal(result.usage.totalTokens,0);
  assert.deepEqual(result.decision.sourceIds,['quote:visible']);assert.equal(result.decision.requiresApproval,false);
  const edge=await executeTrustedT0(db,A,routeT0Request('Quais propostas estão aguardando resposta?')!);
  assert.deepEqual(edge.sourceIds,result.decision.sourceIds);assert.equal(edge.decision.messageDraft,result.decision.messageDraft);
  const before=db.observations.length;
  const denied=await registry.execute('get_awaiting_quotes',{}, {tenant:{...tenant,role:'channel'},traceId:'deny'});
  assert.equal(denied.execution.error?.code,'permission_denied');assert.equal(db.observations.length,before);
});

test('trusted request persists evidence once and replay does not query operational records or call a model again',async()=>{
  const reader=dbFor({quotes:[quote('persisted-source')]});let saved:any;let finishes=0;const rpcCalls:string[]=[];
  const db={...reader,rpc:async(name:string,args:any)=>{
    rpcCalls.push(name);
    if(name==='orkto_wia_claim_request')return {data:saved?{result:'REPLAY',wia_run_id:'run',status:'succeeded',runtime_response:saved}:{result:'STARTED',wia_run_id:'run'},error:null};
    assert.equal(name,'orkto_wia_finish_request');finishes++;assert.equal(args.p_status,'succeeded');saved=args.p_payload;
    return {data:{result:'COMPLETED',wia_run_id:'run'},error:null};
  }};
  const request={workspaceId:A,actorId:A,requestId:'request',traceId:'trace',message:'Quais propostas estão aguardando resposta?',monthlyLimit:10,fingerprint:'same-request'};
  const env={get:()=>undefined};const noModel=(async()=>{throw Error('No model call allowed');}) as typeof fetch;
  const first=await prepareTrustedRequest(db,request,env,noModel);
  assert.equal(first.path,'t0');assert.deepEqual(first.decision.sourceIds,['quote:persisted-source']);
  assert.equal(saved.toolExecutions[0].status,'succeeded');assert.deepEqual(saved.contextRefs,['quote:persisted-source']);
  const count=reader.observations.filter(q=>q.table==='quotes').length;
  const replay=await prepareTrustedRequest(db,request,env,noModel);
  assert.equal(replay.replayed,true);assert.equal(finishes,1);assert.equal(reader.observations.filter(q=>q.table==='quotes').length,count);
  assert.ok(!rpcCalls.some(name=>/pulso|mutation|task/.test(name)));
});

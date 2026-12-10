import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseWiaSale,salePreviewText,wiaSaleConfirmationSchema} from '../supabase/functions/orkto-core-mutations/_shared/wia-sale.ts';
import {prepareTrustedRequest} from '../supabase/functions/orkto-core-mutations/_shared/wia-request.ts';
import {normalizedCustomerName,saleClientPattern} from '../backend/wiaos/sale-client-match.js';

test('customer lookup preserves literal SQL wildcard characters and compares accented names exactly',()=>{
 assert.equal(normalizedCustomerName(' JOÃO PAULO '),'joao paulo');
 assert.equal(normalizedCustomerName('Joao Paulo'),normalizedCustomerName('João Paulo'));
 assert.equal(saleClientPattern('João Paulo'),'J___ P__l_');
 assert.equal(saleClientPattern('João%_'),'J___\\%\\_');
});

test('natural sale request extracts supplied facts and integer centavos without closing or charging',()=>{
 for(const amount of ['3400','3.400','3400,00','3.400,00']){
  const draft=parseWiaSale(`João Paulo vai comprar um ar-condicionado de ${amount} reais de mim`)!;
  assert.deepEqual(draft,{version:1,customerName:'João Paulo',product:'ar-condicionado',valueCents:340000,stage:'negotiation'});
  assert.match(salePreviewText(draft),/só acontece após sua confirmação/);
 }
 assert.equal(parseWiaSale('Registre uma venda para João Paulo: ar-condicionado por R$ 3.400,50')?.valueCents,340050);
});
test('questions, examples, missing facts and ambiguous decimal formats stay in ordinary chat',()=>{
 for(const text of ['João Paulo vai comprar um ar-condicionado de 34.00 reais','João Paulo vai comprar um ar-condicionado',
  'Não registre: João Paulo vai comprar um ar-condicionado de 3400 reais','Por exemplo João Paulo vai comprar um ar-condicionado de 3400 reais',
  'João Paulo vai comprar um ar-condicionado de 3400 reais?','João Paulo vai comprar um ar-condicionado de 0 reais'])assert.equal(parseWiaSale(text),null,text);
});
test('confirmation accepts only run reference, explicit approval and customer identifier',()=>{
 const runId='11111111-1111-4111-8111-111111111111';
 assert.equal(wiaSaleConfirmationSchema.safeParse({runId,confirm:true,phone:'(11) 99999-9999'}).success,true);
 for(const value of [{runId,phone:'11999999999'},{runId,confirm:true},{runId,confirm:true,phone:'123'},{runId,confirm:true,phone:'11999999999',valueCents:1}])
  assert.equal(wiaSaleConfirmationSchema.safeParse(value).success,false);
});
test('sale preview uses the audited request gateway without Gemini, Pulso or business writes',async()=>{
 const calls:Array<{name:string,args:any}>=[];
 const db={rpc:async(name:string,args:any)=>{
  calls.push({name,args});return {data:name==='orkto_wia_claim_request'?{result:'STARTED',wia_run_id:'run-fixture'}:{result:'COMPLETED',wia_run_id:'run-fixture'},error:null};
 },from(){throw new Error('Preview must not read or write business tables');}};
 const result=await prepareTrustedRequest(db,{workspaceId:'workspace',actorId:'actor',requestId:'request',traceId:'trace',
  message:'João Paulo vai comprar um ar-condicionado de 3400 reais de mim',monthlyLimit:100,fingerprint:'fingerprint'},
  {get(name){return name==='WIA_SALES_ENABLED'?'ON':undefined;}},async()=>{throw new Error('No model request allowed');});
 assert.equal(result.path,'t0');assert.equal(result.salesDraft?.valueCents,340000);
 assert.equal(result.decision.requiresApproval,false,'confirmation is its own explicit command, not a generic task approval');
 assert.deepEqual(calls.map(c=>c.name),['orkto_wia_claim_request','orkto_wia_finish_request']);
 assert.equal(calls[1].args.p_payload.salesDraft.stage,'negotiation');
});

test('sale preview stays disabled until the matching web release is available',async()=>{
 let calls=0;
 await assert.rejects(prepareTrustedRequest({rpc(){calls++;throw new Error('must not claim');}},
  {workspaceId:'workspace',actorId:'actor',requestId:'request',traceId:'trace',message:'João Paulo vai comprar um ar-condicionado de 3400 reais de mim',monthlyLimit:100,fingerprint:'fingerprint'},
  {get(){return undefined;}}),(error:any)=>error.code==='CONFIGURATION_REQUIRED');
 assert.equal(calls,0);
});

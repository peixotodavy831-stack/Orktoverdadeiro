import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { Request, Response } from 'express';
import { CoreMutationClient, resolveCoreMutationEndpoint } from '../backend/core-mutation-client.js';
import { getProductErrorState, ProductApiError, productApi } from '../src/product/api.js';

const staging = 'https://ghrjongiodziasupakrk.supabase.co';
const production = 'https://qneqljlphgkptebsaonb.supabase.co';

test('a browser timeout discloses the unknown outcome instead of claiming the user is offline',async(t)=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new DOMException('elapsed','TimeoutError');});
  await assert.rejects(productApi('/api/wia/route-agent','fixture-session'),(error:any)=>{
    assert.equal(error.status,408);assert.equal(error.category,'request_timeout');
    assert.match(error.message,/ainda estar em andamento/);assert.equal(getProductErrorState(error),'error');return true;
  });
});

test('live-link publication preserves Quote delivery status and keeps the RPC service-only', async () => {
  const sql = await readFile(resolve('supabase/migrations/20261010170000_live_quote_publication_state.sql'), 'utf8');
  assert.match(sql, /create or replace function public\.orkto_publish_live_quote_command/);
  assert.doesNotMatch(sql, /update public\.quotes set status='sent'/);
  assert.match(sql, /revoke all on function public\.orkto_publish_live_quote_command[^;]+ from public,anon,authenticated;/);
  assert.match(sql, /grant execute on function public\.orkto_publish_live_quote_command[^;]+ to service_role;/);
});

test('the same command endpoint contract resolves independently for staging and production', () => {
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'staging', VITE_SUPABASE_URL: staging }),
    `${staging}/functions/v1/orkto-core-mutations`);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'production', VITE_SUPABASE_URL: production }),
    `${production}/functions/v1/orkto-core-mutations`);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'development', VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }),
    'http://127.0.0.1:54321/functions/v1/orkto-core-mutations');
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'development', NODE_ENV: 'test',
    VITE_SUPABASE_URL: 'http://orkto-test-supabase.invalid' }),
    'http://orkto-test-supabase.invalid/functions/v1/orkto-core-mutations');
});

test('environment mismatch and implicit production routing fail closed', () => {
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'staging', VITE_SUPABASE_URL: production }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'production', VITE_SUPABASE_URL: staging }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'development', VITE_SUPABASE_URL: production }), null);
  assert.equal(resolveCoreMutationEndpoint({ VITE_SUPABASE_URL: staging }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'development', VITE_SUPABASE_URL: 'http://orkto-test-supabase.invalid' }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'production', VITE_SUPABASE_URL: production,
    VERCEL: '1', VERCEL_PROJECT_ID: 'prj_KZm12jmZIKL3Tqnk2I9DBa9MabKc' }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'staging', VITE_SUPABASE_URL: staging,
    VERCEL: '1', VERCEL_PROJECT_ID: 'prj_XiwDjfbGC8sq8L8zb59lcZA4HUny' }), null);
  assert.equal(resolveCoreMutationEndpoint({ APP_ENV: 'development', VITE_SUPABASE_URL: staging,
    ORKTO_DEVELOPMENT_SUPABASE_REF: 'ghrjongiodziasupakrk' }), null);
});

test('unconfigured gateway returns CONFIGURATION_REQUIRED without attempting a direct write', async () => {
  let fetchCalls = 0;
  let sentStatus = 0;
  let sentBody: unknown;
  const res = {
    status(code: number) { sentStatus = code; return this; },
    json(body: unknown) { sentBody = body; return this; },
  } as unknown as Response;
  const req = { get(name: string) { return name === 'x-idempotency-key' ? 'test-wia-key-001' : undefined; }, requestId: 'test-request' } as unknown as Request;
  const client = new CoreMutationClient({ APP_ENV: 'production', VITE_SUPABASE_URL: staging,
    VITE_SUPABASE_ANON_KEY: 'public-test-key' }, async () => {
    fetchCalls += 1;
    throw new Error('must not fetch');
  });
  const result = await client.invoke(req, res, '11111111-1111-4111-8111-111111111111', 'CREATE_CLIENT', { name: 'Test' });
  assert.equal(result, null);
  assert.equal(fetchCalls, 0);
  assert.equal(sentStatus, 503);
  assert.deepEqual(sentBody, { error: 'Mutation Gateway indisponível.', category: 'CONFIGURATION_REQUIRED' });
});

test('WIA gateway configuration failures reach the settings state with an actionable explanation', async () => {
  const req = { get(name: string) { return name === 'x-idempotency-key' ? 'test-wia-key-001' : undefined; }, requestId: 'test-request' } as unknown as Request;
  let status = 0;
  let response: { error: string; category: string } | undefined;
  const res = {
    status(code: number) { status = code; return this; },
    json(body: { error: string; category: string }) { response = body; return this; },
  } as unknown as Response;
  const client = new CoreMutationClient({ APP_ENV: 'staging', VITE_SUPABASE_URL: staging,
    VITE_SUPABASE_ANON_KEY: 'public-test-key' }, async () => Response.json({ code: 'CONFIGURATION_REQUIRED' }, { status: 423 }));
  const result = await client.invoke(req, res, '11111111-1111-4111-8111-111111111111', 'PREPARE_WIA_REQUEST', { message: 'oi' });
  assert.equal(result, null);
  assert.equal(status, 423);
  assert.ok(response);
  assert.match(response.error, /Configurações.*Gemini/);
  assert.equal(getProductErrorState(new ProductApiError(response.error, status, response.category)), 'configuration_required');
});

test('provider rejections remain distinct from user session errors through the web gateway', async () => {
  const failures = [
    ['MODEL_REQUEST_REJECTED',503,/formato do pedido/],
    ['MODEL_AUTHENTICATION_REQUIRED',503,/chave do Gemini/],
    ['MODEL_ACCESS_DENIED',503,/permissões/],
    ['MODEL_NOT_FOUND',503,/modelo.*não está disponível/i],
    ['MODEL_RATE_LIMITED',429,/limite de requisições ou tokens/],
    ['MODEL_TIMEOUT',503,/Gemini demorou/],
    ['MODEL_OUTPUT_LIMIT',503,/limite de tamanho/],
  ] as const;
  for(const [category,httpStatus,explanation] of failures) {
    let status=0;
    let response:{error:string;category:string}|undefined;
    const req={get(name:string){return name==='x-idempotency-key'?'test-wia-key-001':undefined;},requestId:'test-request'} as unknown as Request;
    const res={
      status(code:number){status=code;return this;},
      json(body:{error:string;category:string}){response=body;return this;},
    } as unknown as Response;
    const client=new CoreMutationClient({APP_ENV:'staging',VITE_SUPABASE_URL:staging,
      VITE_SUPABASE_ANON_KEY:'public-test-key'},async()=>Response.json({code:category},{status:httpStatus}));
    await client.invoke(req,res,'11111111-1111-4111-8111-111111111111','PREPARE_WIA_REQUEST',{message:'oi'});
    assert.ok(response);
    assert.equal(status,httpStatus);
    assert.equal(response.category,category);
    assert.match(response.error,explanation);
    assert.equal(getProductErrorState(new ProductApiError(response.error,status,response.category)),'error');
  }
});

test('web runtime has one publishable JWT path and cannot regain service-role or staging-only writes', async () => {
  const source = await readFile(resolve(process.cwd(), 'backend/core-app.ts'), 'utf8');
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|supabaseServiceKey/);
  assert.doesNotMatch(source, /stagingRequestDb|APP_ENV\s*===\s*['"]staging['"]\s*\?\s*req\.authenticatedSupabase/);
  assert.match(source, /const requestDb = supabaseClient \? createRequestScopedClient\(supabaseClient\) : null/);
  assert.match(source, /const membershipDb = req\.authenticatedSupabase/);
  assert.match(source, /ORKTO_EXTERNAL_MESSAGING_ENABLED !== ['"]true['"]/);
  assert.match(source, /AUDIT_MESSAGE_CONFIGURATION_REQUIRED/);
});

test('WIA preparation uses the explicit mutation lifecycle without a direct persistence fallback', async () => {
  const source = await readFile(resolve(process.cwd(), 'backend/operational-routes.ts'), 'utf8');
  const start = source.indexOf("app.post('/api/wia/route-agent'");
  const end = source.indexOf("app.get('/api/reports'", start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /'PREPARE_WIA_REQUEST'/);
  assert.doesNotMatch(route, /START_WIA_RUN|COMPLETE_WIA_RUN|decideWithWia/);
  assert.match(route, /workspaceContext\(req, res, db, false, true\)/);
  assert.doesNotMatch(route, /\.from\(['"]orkto_wia_(runs|events|actions|tool_calls)['"]\)/);
  assert.doesNotMatch(route, /orkto_consume_plan_usage/);
});

test('plan catalog read is scoped by the Edge membership and does not grant direct table reads', async () => {
  const route = await readFile(resolve(process.cwd(), 'backend/operational-routes.ts'), 'utf8');
  const edge = await readFile(resolve(process.cwd(), 'supabase/functions/orkto-core-mutations/index.ts'), 'utf8');
  const catalog = route.slice(route.indexOf("app.get('/api/plan/catalog'"), route.indexOf("app.get('/api/billing/current'"));
  assert.match(catalog, /workspaceContext\(req, res, db, false, true\)/);
  assert.match(catalog, /'READ_PLAN_CATALOG'/);
  assert.doesNotMatch(catalog, /db\.from\('orkto_plan_price_versions'\)/);
  assert.ok(edge.indexOf("command === 'READ_PLAN_CATALOG'", edge.indexOf('membership.status')) > 0);
  assert.match(edge, /price_is_public === true[\s\S]*?price_cents/);
});

test('staging WIA completion is computed inside Edge and caller-supplied provenance is rejected', async () => {
  const route = await readFile(resolve(process.cwd(), 'backend/operational-routes.ts'), 'utf8');
  const edge = await readFile(resolve(process.cwd(), 'supabase/functions/orkto-core-mutations/index.ts'), 'utf8');
  const section = route.slice(route.indexOf("app.post('/api/wia/route-agent'"), route.indexOf("app.get('/api/reports'"));
  assert.match(section, /'PREPARE_WIA_REQUEST'/);
  assert.match(edge, /command === 'PREPARE_WIA_T0'/);
  assert.match(edge, /prepareTrustedRequest\(admin/);
  assert.doesNotMatch(edge, /command === 'COMPLETE_WIA_RUN'|command === 'START_WIA_RUN'/);
});

test('proposal publication and public decisions use explicit gateways without a direct persistence fallback', async () => {
  const core = await readFile(resolve(process.cwd(), 'backend/core-app.ts'), 'utf8');
  const operational = await readFile(resolve(process.cwd(), 'backend/operational-routes.ts'), 'utf8');
  const publicClient = await readFile(resolve(process.cwd(), 'backend/public-proposal-client.ts'), 'utf8');
  const publicationStart = core.indexOf('app.post("/api/proposal/generate"');
  const publicationEnd = core.indexOf('app.post("/api/quotes/:quoteId/email"', publicationStart);
  assert.ok(publicationStart >= 0 && publicationEnd > publicationStart);
  const publication = core.slice(publicationStart, publicationEnd);
  const live = operational.slice(operational.indexOf("app.post('/api/live-quotes/from-quote"));
  assert.match(publication, /'PUBLISH_LIVE_QUOTE'/);
  assert.doesNotMatch(publication, /\.from\(['"](?:proposals|quotes|orkto_live_quotes)['"]\)/);
  assert.match(live, /'PUBLISH_LIVE_QUOTE'/);
  assert.match(live, /workspaceContext\(req, res, db, false, true\)/,
    'live Quote publication must delegate plan authorization to the gateway in public-key-only Preview');
  assert.match(live, /invokePublicProposal/);
  assert.doesNotMatch(live, /\.from\(['"](?:proposals|quotes|orkto_live_quotes|orkto_live_quote_events)['"]\)\.(?:insert|update|upsert|delete)/);
  assert.match(publicClient, /resolveCoreMutationEndpoint/);
  assert.doesNotMatch(publicClient, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(core, /LEGACY_LINK_DISABLED/);
  assert.match(core, /Envio externo de proposta está desativado/);
});

test('Quote retention uses the scoped gateway and never returns a raw RPC error', async () => {
  const core = await readFile(resolve(process.cwd(), 'backend/core-app.ts'), 'utf8');
  const start = core.indexOf("app.post('/api/quotes/:quoteId/extend'");
  const end = core.indexOf('app.post("/api/proposal/generate"', start);
  assert.ok(start >= 0 && end > start);
  const route = core.slice(start, end);
  assert.match(route, /'EXTEND_QUOTE_RETENTION'/);
  assert.doesNotMatch(route, /\.rpc\(|error\.message/);
  const edge = await readFile(resolve(process.cwd(), 'supabase/functions/orkto-core-mutations/index.ts'), 'utf8');
  assert.match(edge, /orkto_extend_quote_retention_command/);
});

test('WIA refuses an absent idempotency key before any provider transport', async () => {
  let calls=0,status=0,body:any;
  const client=new CoreMutationClient({APP_ENV:'staging',VITE_SUPABASE_URL:'https://ghrjongiodziasupakrk.supabase.co',VITE_SUPABASE_ANON_KEY:'fixture-public'},async()=>{calls++;throw new Error('unexpected transport');});
  const req={get(){return undefined;}} as unknown as Request;
  const res={status(value:number){status=value;return this;},json(value:any){body=value;return this;}} as unknown as Response;
  const response=await client.invoke(req,res,'11111111-1111-4111-8111-111111111111','PREPARE_WIA_REQUEST',{message:'Olá'});
  assert.equal(response,null);assert.equal(status,400);assert.equal(body.category,'IDEMPOTENCY_KEY_REQUIRED');assert.equal(calls,0);
});

test('closed Meta window without a template returns an actionable PT-BR refusal, not a generic failure',async()=>{
  let status=0,response:{error:string;category:string}|undefined;
  const req={get(name:string){return name==='x-idempotency-key'?'test-send-key-0001':undefined;},requestId:'test-request'} as unknown as Request;
  const res={status(code:number){status=code;return this;},
    json(body:{error:string;category:string}){response=body;return this;}} as unknown as Response;
  const client=new CoreMutationClient({APP_ENV:'staging',VITE_SUPABASE_URL:staging,VITE_SUPABASE_ANON_KEY:'public-test-key'},
    async()=>Response.json({code:'WHATSAPP_TEMPLATE_REQUIRED'},{status:423}));
  const result=await client.invoke(req,res,'11111111-1111-4111-8111-111111111111','SEND_WHATSAPP_MESSAGE',
    {conversationId:'22222222-2222-4222-8222-222222222222',content:'Olá, tudo bem?'});
  assert.equal(result,null);
  assert.equal(status,423);
  assert.ok(response);
  assert.equal(response.category,'WHATSAPP_TEMPLATE_REQUIRED');
  assert.match(response.error,/janela de 24 h/);
  assert.match(response.error,/envie uma mensagem/);
  assert.match(response.error,/template no servidor/);
  assert.match(response.error,/Nada foi enviado/);
  assert.equal(getProductErrorState(new ProductApiError(response.error,status,response.category)),'configuration_required');
});

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { resolveModelProvider } from '../backend/wiaos/model-provider.js';
import { decideWithWia, isMockFallbackAllowed, WiaUnavailableError } from '../backend/wiaos/wia-service.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '10000';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const context = { openQuotes: 1, pendingValue: 100, clients: 1 };
const input = (env: NodeJS.ProcessEnv) => ({ message: 'Como estão as coisas?', context, sourceIds: ['quote:1'], env });

const realFetch = globalThis.fetch;
let providerStatus = 500;
before(() => {
  globalThis.fetch = (async (target: any, init?: any) => {
    const url = String(target?.url ?? target);
    if (url.includes('generativelanguage.googleapis.com')) return new Response('{}', { status: providerStatus });
    return realFetch(target, init);
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

test('policy default: mock fallback allowed in development, denied in production, overridable by env', () => {
  assert.equal(isMockFallbackAllowed({}), true);
  assert.equal(isMockFallbackAllowed({ NODE_ENV: 'production' }), false);
  assert.equal(isMockFallbackAllowed({ RAILWAY_ENVIRONMENT: 'production' }), false);
  assert.equal(isMockFallbackAllowed({ NODE_ENV: 'production', WIA_ALLOW_MOCK_FALLBACK: 'true' }), true);
  assert.equal(isMockFallbackAllowed({ WIA_ALLOW_MOCK_FALLBACK: 'false' }), false);
});

test('resolveModelProvider tells a missing key apart from a deliberate mock', () => {
  assert.equal(resolveModelProvider({ WIA_MODEL_PROVIDER: 'mock' }).fallbackReason, undefined);
  assert.equal(resolveModelProvider({}).fallbackReason, 'no_provider_configured');
  assert.equal(resolveModelProvider({ WIA_MODEL_PROVIDER: 'gemini' }).fallbackReason, 'provider_not_configured:gemini');
  assert.equal(resolveModelProvider({ GEMINI_API_KEY: 'k' }).fallbackReason, undefined);
  assert.equal(resolveModelProvider({ GEMINI_API_KEY: 'k' }).provider.name, 'gemini');
});

test('missing provider key: development falls back with an explicit fallbackReason', async () => {
  const result = await decideWithWia(input({ WIA_MODEL_PROVIDER: 'gemini' }));
  assert.equal(result.mode, 'simulated');
  assert.equal(result.fallbackReason, 'provider_not_configured:gemini');
});

test('missing provider key: production refuses instead of answering with the mock', async () => {
  await assert.rejects(() => decideWithWia(input({ NODE_ENV: 'production', WIA_MODEL_PROVIDER: 'gemini' })), (error: unknown) =>
    error instanceof WiaUnavailableError && error.reason === 'provider_not_configured:gemini');
  await assert.rejects(() => decideWithWia(input({ NODE_ENV: 'production' })), WiaUnavailableError);
});

test('provider failure: allowed fallback is flagged, denied fallback is an error', async () => {
  const env = { GEMINI_API_KEY: 'k' };
  const flagged = await decideWithWia(input(env));
  assert.equal(flagged.fallbackReason, 'provider_error:gemini');
  assert.equal(flagged.usage.provider, 'mock');
  await assert.rejects(() => decideWithWia(input({ ...env, NODE_ENV: 'production' })), (error: unknown) =>
    error instanceof WiaUnavailableError && error.reason === 'provider_error:gemini');
  const allowed = await decideWithWia(input({ ...env, NODE_ENV: 'production', WIA_ALLOW_MOCK_FALLBACK: 'true' }));
  assert.equal(allowed.fallbackReason, 'provider_error:gemini');
});

test('an explicit mock provider is deliberate: no fallbackReason, even in production', async () => {
  const result = await decideWithWia(input({ NODE_ENV: 'production', WIA_MODEL_PROVIDER: 'mock' }));
  assert.equal(result.fallbackReason, undefined);
  assert.equal(result.mode, 'simulated');
});

// ---- route level: 503 and audit/usage write checks ----
let server: TestServer;
let fake: FakeSupabase;
let token: string;
let setSupabase: (admin: unknown, anon: unknown) => void;
const saved: Record<string, string | undefined> = {};
const keys = ['NODE_ENV', 'WIA_MODEL_PROVIDER', 'GEMINI_API_KEY', 'DEEPSEEK_API_KEY', 'WIA_ALLOW_MOCK_FALLBACK', 'RAILWAY_ENVIRONMENT', 'VERCEL_ENV', 'ASAAS_ENVIRONMENT'];

before(async () => {
  for (const key of keys) saved[key] = process.env[key];
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  setSupabase = core.__testing.setSupabase;
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } });
beforeEach(() => {
  for (const key of keys) delete process.env[key];
  fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  setSupabase(fake, fake);
});
const decide = () => fetch(`${server.baseUrl}/api/wia/decide`, json(token, { message: 'Como estão as coisas?' }));

test('/api/wia/decide answers a clear 503 when production has no usable provider', async () => {
  process.env.NODE_ENV = 'production';
  const response = await decide();
  assert.equal(response.status, 503);
  const body = await response.json() as { code: string; reason: string; traceId: string };
  assert.deepEqual([body.code, body.reason], ['wia_provider_unavailable', 'no_provider_configured']);
  assert.ok(body.traceId);
  assert.equal(fake.rows('orkto_audit_log').length, 0, 'nothing is recorded for an answer that was never produced');
});

test('/api/wia/decide exposes fallbackReason and records it in the audit log', async () => {
  const response = await decide();
  assert.equal(response.status, 200);
  const body = await response.json() as { fallbackReason: string; mode: string };
  assert.deepEqual([body.fallbackReason, body.mode], ['no_provider_configured', 'simulated']);
  assert.equal(fake.rows('orkto_audit_log')[0].event_data.fallback_reason, 'no_provider_configured');
  assert.equal(fake.rows('orkto_model_usage')[0].provider, 'mock');
});

test('failed audit/usage writes are surfaced (logged), not silently dropped (W-05)', async () => {
  fake.failNext('orkto_audit_log', 'insert', { message: 'audit down' });
  fake.failNext('orkto_model_usage', 'insert', { message: 'usage down' });
  const logged: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
  try {
    const response = await decide();
    assert.equal(response.status, 200);
  } finally { console.error = original; }
  assert.ok(logged.some(line => line.includes('orkto_audit_log') && line.includes('audit down')), logged.join('\n'));
  assert.ok(logged.some(line => line.includes('orkto_model_usage') && line.includes('usage down')), logged.join('\n'));
});

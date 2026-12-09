import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { resolveDemoLogin } from '../backend/lib/runtime-env.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';

test('demo login is disabled by default and without the explicit flag', () => {
  assert.deepEqual(resolveDemoLogin({}), { enabled: false, reason: 'flag_disabled' });
  assert.deepEqual(resolveDemoLogin({ DEMO_LOGIN_PASSWORD: 'long-enough-pass' }), { enabled: false, reason: 'flag_disabled' });
  assert.deepEqual(resolveDemoLogin({ ENABLE_DEMO_LOGIN: 'false', DEMO_LOGIN_PASSWORD: 'long-enough-pass' }), { enabled: false, reason: 'flag_disabled' });
});

test('demo login is refused in every production signal even with the flag', () => {
  const base = { ENABLE_DEMO_LOGIN: 'true', DEMO_LOGIN_PASSWORD: 'long-enough-pass' };
  for (const extra of [
    { NODE_ENV: 'production' }, { VERCEL_ENV: 'production' }, { RAILWAY_ENVIRONMENT: 'production' },
    { RAILWAY_ENVIRONMENT: 'Production' }, { ASAAS_ENVIRONMENT: 'production' },
  ]) {
    assert.deepEqual(resolveDemoLogin({ ...base, ...extra }), { enabled: false, reason: 'production' }, JSON.stringify(extra));
  }
});

test('demo login needs a password from env', () => {
  assert.deepEqual(resolveDemoLogin({ ENABLE_DEMO_LOGIN: 'true' }), { enabled: false, reason: 'missing_password' });
  assert.deepEqual(resolveDemoLogin({ ENABLE_DEMO_LOGIN: 'true', DEMO_LOGIN_PASSWORD: 'short' }), { enabled: false, reason: 'missing_password' });
  const ok = resolveDemoLogin({ ENABLE_DEMO_LOGIN: 'true', DEMO_LOGIN_PASSWORD: 'long-enough-pass', NODE_ENV: 'development', ASAAS_ENVIRONMENT: 'sandbox' });
  assert.deepEqual(ok, { enabled: true, email: 'demo@orkto.co', password: 'long-enough-pass' });
});

test('the backend source carries no hard-coded demo credentials', () => {
  const source = readFileSync(new URL('../backend/core-app.ts', import.meta.url), 'utf8');
  assert.equal(/demo123456/.test(source), false);
  assert.equal(/password:\s*['"][^'"]+['"]/.test(source), false);
});

let server: TestServer;
let fake: FakeSupabase;
const saved: Record<string, string | undefined> = {};
const keys = ['ENABLE_DEMO_LOGIN', 'DEMO_LOGIN_PASSWORD', 'NODE_ENV', 'VERCEL_ENV', 'RAILWAY_ENVIRONMENT', 'ASAAS_ENVIRONMENT'];

before(async () => {
  for (const key of keys) saved[key] = process.env[key];
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  fake = new FakeSupabase();
  fake.auth.signInWithPassword = async () => ({ data: { session: { access_token: 'abc' } as never }, error: null as never });
  core.__testing.setSupabase(fake, fake);
  server = await listen(createApiApp({ env: {} }));
});
after(async () => {
  await server.close();
  for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
});
beforeEach(() => { for (const key of keys) delete process.env[key]; });

test('POST /api/auth/demo-login answers 403 by default', async () => {
  const response = await fetch(`${server.baseUrl}/api/auth/demo-login`, json(null));
  assert.equal(response.status, 403);
  assert.equal((await response.json() as { code: string }).code, 'demo_login_disabled');
});

test('POST /api/auth/demo-login answers 403 in production even with the flag', async () => {
  process.env.ENABLE_DEMO_LOGIN = 'true'; process.env.DEMO_LOGIN_PASSWORD = 'long-enough-pass'; process.env.RAILWAY_ENVIRONMENT = 'production';
  assert.equal((await fetch(`${server.baseUrl}/api/auth/demo-login`, json(null))).status, 403);
});

test('POST /api/auth/demo-login answers 503 when enabled without a password', async () => {
  process.env.ENABLE_DEMO_LOGIN = 'true';
  assert.equal((await fetch(`${server.baseUrl}/api/auth/demo-login`, json(null))).status, 503);
});

test('POST /api/auth/demo-login returns a session only when explicitly enabled outside production', async () => {
  process.env.ENABLE_DEMO_LOGIN = 'true'; process.env.DEMO_LOGIN_PASSWORD = 'long-enough-pass';
  const response = await fetch(`${server.baseUrl}/api/auth/demo-login`, json(null));
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { session: { access_token: string } }).session.access_token, 'abc');
});

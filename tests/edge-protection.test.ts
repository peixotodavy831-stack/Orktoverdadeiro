import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { buildAllowedOrigins, isOriginAllowed } from '../backend/lib/cors.js';
import { safeEqualSecret } from '../backend/lib/secrets.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '1000';
process.env.APP_URL = 'https://app.example.com/';
process.env.PUBLIC_SITE_URL = 'https://www.example.com';
process.env.ALLOWED_ORIGINS = 'https://extra.example.com, https://other.example.com';
process.env.WHATSAPP_WEBHOOK_SECRET = 'secret-a';

const USER_ID = '11111111-1111-4111-8111-111111111111';
let server: TestServer;
let token: string;

before(async () => {
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  const fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  core.__testing.setSupabase(fake, fake);
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); });

const withOrigin = (origin: string, body: unknown = {}) => json(null, body, 'POST', { origin });

test('buildAllowedOrigins merges APP_URL, PUBLIC_SITE_URL and ALLOWED_ORIGINS', () => {
  const allowed = buildAllowedOrigins({ APP_URL: 'https://app.example.com/', PUBLIC_SITE_URL: 'https://www.example.com', ALLOWED_ORIGINS: 'https://a.example.com, junk ,https://b.example.com' });
  for (const origin of ['https://app.example.com', 'https://www.example.com', 'https://a.example.com', 'https://b.example.com', 'http://localhost:5173']) assert.equal(allowed.has(origin), true, origin);
  assert.equal(allowed.has('junk'), false);
});

test('isOriginAllowed accepts same-origin by Host and rejects strangers', () => {
  const allowed = new Set<string>();
  assert.equal(isOriginAllowed('https://api.up.railway.app', 'api.up.railway.app', allowed), true);
  assert.equal(isOriginAllowed('https://evil.example', 'api.up.railway.app', allowed), false);
  assert.equal(isOriginAllowed('null', 'api.up.railway.app', allowed), false);
});

test('same-origin POST is not blocked by CORS', async () => {
  const response = await fetch(`${server.baseUrl}/api/waitlist`, withOrigin(server.baseUrl));
  assert.notEqual(response.status, 403);
});

test('configured domains are allowed', async () => {
  for (const origin of ['https://app.example.com', 'https://www.example.com', 'https://extra.example.com', 'https://other.example.com']) {
    const response = await fetch(`${server.baseUrl}/api/waitlist`, withOrigin(origin));
    assert.notEqual(response.status, 403, origin);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
  }
});

test('unknown origins get a JSON 403 (not a 500), including preflight', async () => {
  const response = await fetch(`${server.baseUrl}/api/waitlist`, withOrigin('https://evil.example'));
  assert.equal(response.status, 403);
  assert.match(response.headers.get('content-type') || '', /application\/json/);
  assert.equal((await response.json() as { code: string }).code, 'CORS_ORIGIN_DENIED');
  const preflight = await fetch(`${server.baseUrl}/api/quotes`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
  assert.equal(preflight.status, 403);
});

test('safeEqualSecret never throws and compares bytes', () => {
  assert.equal(safeEqualSecret('secret-a', 'secret-a'), true);
  assert.equal(safeEqualSecret('secrét-a', 'secret-a'), false);
  assert.equal(safeEqualSecret('x', 'secret-a'), false);
  assert.equal(safeEqualSecret(undefined, 'secret-a'), false);
  assert.equal(safeEqualSecret(['secret-a'], 'secret-a'), false);
  assert.equal(safeEqualSecret('secret-a', ''), false);
});

test('webhook secret with a non-ASCII character of the same length answers 401, not 500', async () => {
  const response = await fetch(`${server.baseUrl}/api/whatsapp/webhook`, json(null, { from: '5511999999999', message: 'oi' }, 'POST', { 'x-orkto-webhook-secret': 'secrét-a' }));
  assert.equal(response.status, 401);
});

test('public routes cap the body at 100kb with a JSON 413', async () => {
  const response = await fetch(`${server.baseUrl}/api/waitlist`, json(null, { email: 'a@example.com', name: 'x'.repeat(150_000) }));
  assert.equal(response.status, 413);
  assert.equal((await response.json() as { code: string }).code, 'payload_too_large');
});

test('malformed JSON answers a JSON 400', async () => {
  const response = await fetch(`${server.baseUrl}/api/waitlist`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(response.status, 400);
  assert.equal((await response.json() as { code: string }).code, 'invalid_json');
});

test('only the profile endpoint accepts large bodies (up to 10mb)', async () => {
  const big = { display_name: 'A', email: 'a@example.com', company_name: 'Co', company_logo: 'x'.repeat(2_000_000) };
  const profile = await fetch(`${server.baseUrl}/api/profile`, json(token, big, 'PUT'));
  assert.notEqual(profile.status, 413);
  const quotes = await fetch(`${server.baseUrl}/api/quotes`, json(token, { ...big, items: [] }));
  assert.equal(quotes.status, 413);
});

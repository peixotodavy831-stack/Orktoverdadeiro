import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

// I-01: the API must boot (and keep serving non-email routes) without RESEND_API_KEY.
process.env.RESEND_API_KEY = '';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const QUOTE_ID = '33333333-3333-4333-8333-333333333333';

let server: TestServer;
let token: string;
let fake: FakeSupabase;
let testing: { setSupabase: (admin: unknown, anon: unknown) => void; setResend: (client: unknown) => void };

before(async () => {
  // Importing must not throw even though the key is empty.
  const factory = await import('../backend/app-factory.js');
  const core = await import('../backend/core-app.js');
  testing = core.__testing;
  fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  testing.setSupabase(fake, fake);
  server = await listen(factory.createApiApp({ env: {} }));
});

after(async () => { await server.close(); });

test('app imports and serves /api/health without RESEND_API_KEY', async () => {
  const response = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { status: string }).status, 'ok');
});

test('e-mail route answers 503 (not a crash) when the key is missing', async () => {
  const response = await fetch(`${server.baseUrl}/api/quotes/${QUOTE_ID}/email`, json(token, { to: 'cliente@example.com', subject: 'Proposta', message: 'Olá' }));
  assert.equal(response.status, 503);
  assert.equal((await response.json() as { code: string }).code, 'email_not_configured');
});

test('approve flow without a key still succeeds and skips e-mail', async () => {
  const [quote] = fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'sent', quote_number: 'Q1', client_name: 'Ana', client_email: 'ana@example.com', total: 100 }]);
  fake.seed('profiles', [{ id: USER_ID, company_name: 'ACME', email: 'dono@example.com' }]);
  fake.seed('proposals', [{ id: 'p1', slug: 'AbCdEfGh', quote_id: quote.id, user_id: USER_ID, is_active: true, expires_at: new Date(Date.now() + 86400000).toISOString() }]);
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh/approve`, json(null, { clientName: 'Ana' }));
  assert.equal(response.status, 200);
  assert.equal(fake.rows('quotes')[0].status, 'approved');
});

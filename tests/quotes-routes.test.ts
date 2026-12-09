import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { buildSentryOptions, resolveTracesSampleRate, scrubSentryEvent } from '../backend/lib/sentry-config.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '1000';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const QUOTE_ID = '33333333-3333-4333-8333-333333333333';
let server: TestServer;
let fake: FakeSupabase;
let token: string;
let setSupabase: (admin: unknown, anon: unknown) => void;

before(async () => {
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  setSupabase = core.__testing.setSupabase;
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); });
beforeEach(() => {
  fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  fake.seed('profiles', [{ id: USER_ID, active_plan: 'free' }]);
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'draft', client_name: 'Ana', client_phone: '1199', items: [{ id: 'a', name: 'Serviço', quantity: 2, unitPrice: 100, discount: 10 }], subtotal: 200, discount_total: 20, taxes: 0, total: 180 }]);
  setSupabase(fake, fake);
});

const put = (body: unknown, id = QUOTE_ID) => fetch(`${server.baseUrl}/api/quotes/${id}`, json(token, body, 'PUT'));

test('PUT ignores client-supplied totals and recalculates them from items', async () => {
  const response = await put({ total: 1, subtotal: 1, discountTotal: 999, discount_total: 999, items: [{ name: 'Troca', quantity: 3, unitPrice: 50, discount: 0 }], taxes: 10 });
  assert.equal(response.status, 200);
  const stored = fake.rows('quotes')[0];
  assert.equal(stored.subtotal, 150);
  assert.equal(stored.discount_total, 0);
  assert.equal(stored.taxes, 10);
  assert.equal(stored.total, 160);
});

test('PUT without items still never trusts a forged total', async () => {
  const response = await put({ notes: 'obs', total: 1 });
  assert.equal(response.status, 200);
  const stored = fake.rows('quotes')[0];
  assert.equal(stored.notes, 'obs');
  assert.equal(stored.total, 180);
});

test('PUT accepts the full camelCase quote the front-end sends and strips unknown keys', async () => {
  const response = await put({ id: 'x', userId: 'attacker', quoteNumber: 'HACK', clientName: 'Ana B', status: 'sent', items: [{ name: 'A', quantity: 1, unitPrice: 10, discount: 0 }], sentAt: 'x' });
  assert.equal(response.status, 200);
  const stored = fake.rows('quotes')[0];
  assert.equal(stored.client_name, 'Ana B');
  assert.equal(stored.user_id, USER_ID);
  assert.equal(stored.quote_number, undefined);
  assert.equal(stored.total, 10);
});

test('PUT validates status, e-mail, items and the id format', async () => {
  assert.equal((await put({ status: 'hacked' })).status, 400);
  assert.equal((await put({ clientEmail: 'not-an-email' })).status, 400);
  assert.equal((await put({ items: [{ name: '', quantity: 0, unitPrice: -1 }] })).status, 400);
  assert.equal((await put({ notes: 'x'.repeat(6000) })).status, 400);
  assert.equal((await put({ notes: 'ok' }, 'not-a-uuid')).status, 404);
  assert.equal((await put({})).status, 400);
});

test('POST translates the database plan-limit exception into 403 (no "starter" plan)', async () => {
  fake.failNext('quotes', 'insert', { message: 'Limite de orçamentos ativos do plano atingido', code: 'P0001' });
  const response = await fetch(`${server.baseUrl}/api/quotes`, json(token, { clientName: 'Zé', clientPhone: '1188', items: [{ name: 'A', quantity: 1, unitPrice: 5 }] }));
  assert.equal(response.status, 403);
  const body = await response.json() as { limitReached: boolean; error: string };
  assert.equal(body.limitReached, true);
  assert.match(body.error, /Limite de 5 propostas ativas atingido no plano free/);
});

test('POST creates a quote when the database allows it (no server-side pre-count)', async () => {
  const response = await fetch(`${server.baseUrl}/api/quotes`, json(token, { clientName: 'Zé', clientPhone: '1188', items: [{ name: 'A', quantity: 2, unitPrice: 5 }] }));
  assert.equal(response.status, 200);
  assert.equal(fake.rows('quotes').length, 2);
  assert.equal(fake.countCalls('quotes', 'select'), 0);
});

test('quote routes answer 503 service_unavailable (not 404) when Supabase env is missing', async () => {
  setSupabase(null, null);
  for (const [path, init] of [['/api/quotes/list', undefined], [`/api/quotes/${QUOTE_ID}`, json(token, { notes: 'x' }, 'PUT')]] as const) {
    const response = await fetch(`${server.baseUrl}${path}`, init ?? { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json() as { code: string }).code, 'service_unavailable');
  }
});

test('Sentry options come from env: no DSN means disabled, default sample rate 0.05, no PII', () => {
  const defaults = buildSentryOptions({});
  assert.equal(defaults.enabled, false);
  assert.equal(defaults.dsn, undefined);
  assert.equal(defaults.tracesSampleRate, 0.05);
  assert.equal(defaults.sendDefaultPii, false);
  const configured = buildSentryOptions({ SENTRY_DSN: 'https://k@example.ingest.sentry.io/1', SENTRY_TRACES_SAMPLE_RATE: '0.5', RAILWAY_ENVIRONMENT: 'staging' });
  assert.deepEqual([configured.enabled, configured.tracesSampleRate, configured.environment], [true, 0.5, 'staging']);
  assert.equal(resolveTracesSampleRate('7'), 1);
  assert.equal(resolveTracesSampleRate('-1'), 0);
  assert.equal(resolveTracesSampleRate('abc'), 0.05);
});

test('scrubSentryEvent drops request bodies, cookies and credential headers', () => {
  const event = scrubSentryEvent({ request: { data: { cpf: '1' }, cookies: { a: 'b' }, headers: { Authorization: 'Bearer x', 'x-orkto-webhook-secret': 's', accept: 'json' } } });
  assert.deepEqual(event.request, { headers: { accept: 'json' } });
});

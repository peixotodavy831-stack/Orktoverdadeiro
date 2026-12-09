import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { billingReference, parseBillingReference, planFromSubscriptionValue } from '../backend/lib/billing.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '1000';
process.env.PROPOSAL_RATE_LIMIT_MAX = '1000';
process.env.PIX_RATE_LIMIT_MAX = '1000';
process.env.ASAAS_WEBHOOK_SECRET = 'asaas-secret';
process.env.ASAAS_ENVIRONMENT = 'sandbox';
process.env.ASAAS_GLOBAL_CUSTOMER_ID = 'cus_test';
delete process.env.ASAAS_API_KEY;

const USER_ID = '11111111-1111-4111-8111-111111111111';
const QUOTE_ID = '33333333-3333-4333-8333-333333333333';
let server: TestServer;
let fake: FakeSupabase;
let setSupabase: (admin: unknown, anon: unknown) => void;

type AsaasCall = { method: string; path: string };
let asaasCalls: AsaasCall[] = [];
let asaasHandler: (call: AsaasCall) => { status?: number; body: unknown } = () => ({ status: 404, body: {} });
const realFetch = globalThis.fetch;

before(async () => {
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  setSupabase = core.__testing.setSupabase;
  server = await listen(createApiApp({ env: {} }));
  // Intercept only Asaas calls; the test HTTP server is still reached through the real fetch.
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (!url.includes('asaas.com')) return realFetch(input, init);
    const call = { method: String(init?.method || 'GET'), path: url.replace(/^https:\/\/[^/]+\/v3/, '') };
    asaasCalls.push(call);
    const { status = 200, body } = asaasHandler(call);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});
after(async () => { globalThis.fetch = realFetch; await server.close(); });
beforeEach(() => {
  fake = new FakeSupabase();
  fake.unique.asaas_webhook_events = [['event_id']];
  fake.seed('profiles', [{ id: USER_ID, active_plan: 'free' }]);
  setSupabase(fake, fake);
  asaasCalls = [];
  asaasHandler = () => ({ status: 404, body: {} });
  delete process.env.ASAAS_API_KEY;
});

const webhook = (body: unknown, secret = 'asaas-secret') => fetch(`${server.baseUrl}/api/asaas/webhook`, json(null, body, 'POST', { 'asaas-access-token': secret }));
const paymentEvent = (payment: Record<string, unknown>, event = 'PAYMENT_RECEIVED', id = `evt_${randomUUID()}`) => ({ id, event, payment: { id: 'pay_1', value: 100, ...payment } });

// ---- B-03 ----
test('parseBillingReference only trusts UUID user ids', () => {
  assert.deepEqual(parseBillingReference(billingReference(USER_ID, 'pro')), { userId: USER_ID, plan: 'pro' });
  assert.deepEqual(parseBillingReference(USER_ID), { userId: USER_ID, plan: '' });
  for (const bad of ['not-a-uuid', 'orkto-plan:x:pro', `orkto-plan:${USER_ID}:enterprise`, `orkto-plan:${USER_ID}:pro:extra`, "orkto-plan:x';drop table:pro", '', null, undefined, 42]) {
    assert.deepEqual(parseBillingReference(bad), { userId: '', plan: '' }, String(bad));
  }
});

test('planFromSubscriptionValue is an exact map, not a >= threshold', () => {
  assert.equal(planFromSubscriptionValue(79), 'pro');
  assert.equal(planFromSubscriptionValue('299'), 'business');
  assert.equal(planFromSubscriptionValue(300), null);
  assert.equal(planFromSubscriptionValue(150), null);
});

test('CHECKOUT_PAID with a valid reference grants the plan; a non-UUID reference is acknowledged without a 500', async () => {
  const good = await webhook({ id: 'evt_c1', event: 'CHECKOUT_PAID', checkout: { id: 'chk_1', externalReference: billingReference(USER_ID, 'business'), items: [{ value: 299, quantity: 1 }] } });
  assert.equal(good.status, 200);
  assert.equal(fake.rows('profiles')[0].active_plan, 'business');
  const bad = await webhook({ id: 'evt_c2', event: 'CHECKOUT_PAID', checkout: { id: 'chk_2', externalReference: 'orkto-plan:garbage:pro' } });
  assert.equal(bad.status, 200);
  assert.equal(fake.countCalls('profiles', 'update'), 1);
});

// ---- B-05 ----
test('a duplicate event id is claimed once and never reprocessed', async () => {
  const event = { id: 'evt_dup', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_s', value: 79, subscription: 'sub_1', externalReference: billingReference(USER_ID, 'pro') } };
  assert.equal((await webhook(event)).status, 200);
  const again = await webhook(event);
  assert.equal(again.status, 200);
  assert.equal((await again.json() as { duplicate: boolean }).duplicate, true);
  assert.equal(fake.countCalls('profiles', 'update'), 1);
  assert.equal(fake.rows('asaas_webhook_events').length, 1);
});

test('a failure while processing releases the claim so the retry succeeds', async () => {
  const event = { id: 'evt_retry', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_s', value: 79, subscription: 'sub_1', externalReference: billingReference(USER_ID, 'pro') } };
  fake.failNext('profiles', 'update');
  assert.equal((await webhook(event)).status, 500);
  assert.equal(fake.rows('asaas_webhook_events').length, 0);
  assert.equal((await webhook(event)).status, 200);
  assert.equal(fake.rows('profiles')[0].active_plan, 'pro');
});

test('webhook rejects a missing/incorrect token', async () => {
  assert.equal((await webhook(paymentEvent({}), 'wrong')).status, 401);
});

// ---- B-02 ----
test('subscription payments take the plan from the reference without calling Asaas', async () => {
  const response = await webhook(paymentEvent({ subscription: 'sub_1', externalReference: billingReference(USER_ID, 'business'), value: 299 }));
  assert.equal(response.status, 200);
  assert.equal(fake.rows('profiles')[0].active_plan, 'business');
  assert.equal(asaasCalls.length, 0);
});

test('legacy references use the explicit value map and a failing Asaas lookup is NOT swallowed', async () => {
  process.env.ASAAS_API_KEY = 'key_sandbox';
  const legacy = (id: string) => paymentEvent({ subscription: 'sub_9', externalReference: USER_ID, value: 299 }, 'PAYMENT_RECEIVED', id);

  asaasHandler = () => ({ status: 500, body: { errors: [{ code: 'x', description: 'down' }] } });
  assert.equal((await webhook(legacy('evt_l1'))).status, 500);
  assert.equal(fake.rows('profiles')[0].active_plan, 'free', 'plan must not be guessed when the lookup fails');
  assert.equal(fake.rows('asaas_webhook_events').length, 0);

  asaasHandler = () => ({ body: { id: 'sub_9', value: 299 } });
  assert.equal((await webhook(legacy('evt_l1'))).status, 200);
  assert.equal(fake.rows('profiles')[0].active_plan, 'business');

  fake.rows('profiles')[0].active_plan = 'free';
  asaasHandler = () => ({ body: { id: 'sub_9', value: 500 } }); // unknown price: no guessing
  assert.equal((await webhook(legacy('evt_l2'))).status, 200);
  assert.equal(fake.rows('profiles')[0].active_plan, 'free');
});

// ---- B-01 ----
test('a payment for an existing quote approves it and records the payment', async () => {
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'pending', total: 100, retention_expires_at: new Date(Date.now() + 86400000).toISOString() }]);
  assert.equal((await webhook(paymentEvent({ externalReference: QUOTE_ID }))).status, 200);
  assert.equal(fake.rows('quotes')[0].status, 'approved');
  const record = fake.rows('payment_records')[0];
  assert.deepEqual([record.quote_id, record.user_id, record.status], [QUOTE_ID, USER_ID, 'confirmed']);
});

test('a payment for a purged quote becomes an orphan record (quote_id null) and answers 200', async () => {
  fake.seed('payment_records', [{ payment_id: 'pay_1', user_id: USER_ID, quote_id: QUOTE_ID, amount: 100, status: 'pending' }]);
  const response = await webhook(paymentEvent({ externalReference: QUOTE_ID }));
  assert.equal(response.status, 200);
  const records = fake.rows('payment_records');
  assert.equal(records.length, 1);
  assert.deepEqual([records[0].quote_id, records[0].user_id, records[0].status], [null, USER_ID, 'confirmed']);
});

test('a payment for an expired quote is recorded as orphan without touching the quote', async () => {
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'approved', total: 100, retention_expires_at: new Date(Date.now() - 1000).toISOString() }]);
  const response = await webhook(paymentEvent({ externalReference: QUOTE_ID }));
  assert.equal(response.status, 200);
  assert.equal(fake.countCalls('quotes', 'update'), 0);
  assert.deepEqual([fake.rows('payment_records')[0].quote_id, fake.rows('payment_records')[0].user_id], [null, USER_ID]);
});

test('an orphan payment with no identifiable owner is kept in orphan_payments and still acknowledged', async () => {
  const response = await webhook(paymentEvent({ externalReference: QUOTE_ID, id: 'pay_unknown' }));
  assert.equal(response.status, 200);
  assert.equal(fake.rows('payment_records').length, 0);
  assert.equal(fake.rows('orphan_payments').length, 1);
  assert.equal(fake.rows('orphan_payments')[0].payment_id, 'pay_unknown');
});

test('a non-UUID payment reference never reaches the database as a quote id', async () => {
  const response = await webhook(paymentEvent({ externalReference: "1' or '1'='1" }));
  assert.equal(response.status, 200);
  assert.equal(fake.countCalls('quotes', 'select'), 0);
});

// ---- B-07 ----
function pixSetup(quoteExtra: Record<string, unknown> = {}) {
  process.env.ASAAS_API_KEY = 'key_sandbox';
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'approved', total: 100, ...quoteExtra }]);
  fake.seed('proposals', [{ slug: 'AbCdEfGh', quote_id: QUOTE_ID, user_id: USER_ID, is_active: true, expires_at: new Date(Date.now() + 86400000).toISOString() }]);
  let created = 0;
  asaasHandler = call => {
    if (call.method === 'POST' && call.path === '/payments') { created += 1; return { body: { id: `pay_new_${created}`, status: 'PENDING' } }; }
    if (call.path.endsWith('/pixQrCode')) return { body: { encodedImage: 'IMG', payload: '000201' } };
    return { status: 404, body: {} };
  };
}
const pix = () => fetch(`${server.baseUrl}/api/proposal/AbCdEfGh/pix`, json(null));

test('PIX reuses the pending charge of the same quote instead of creating another', async () => {
  pixSetup();
  const first = await (await pix()).json() as { paymentId: string; pix: { key: string } };
  const second = await (await pix()).json() as { paymentId: string; reused?: boolean; pix: { key: string } };
  assert.equal(first.paymentId, 'pay_new_1');
  assert.equal(second.paymentId, 'pay_new_1');
  assert.equal(second.reused, true);
  assert.equal(second.pix.key, '000201');
  assert.equal(asaasCalls.filter(call => call.method === 'POST' && call.path === '/payments').length, 1);
  assert.equal(fake.rows('payment_records').length, 1);
});

test('PIX creates a new charge when the quote total changed', async () => {
  pixSetup();
  await pix();
  fake.rows('quotes')[0].total = 120;
  const body = await (await pix()).json() as { paymentId: string };
  assert.equal(body.paymentId, 'pay_new_2');
});

test('PIX refuses a quote that is already paid', async () => {
  pixSetup();
  fake.seed('payment_records', [{ payment_id: 'pay_paid', user_id: USER_ID, quote_id: QUOTE_ID, amount: 100, status: 'confirmed' }]);
  const response = await pix();
  assert.equal(response.status, 409);
  assert.equal(asaasCalls.length, 0);
});

test('PIX responses carry the per-slug rate-limit headers', async () => {
  pixSetup();
  const response = await pix();
  assert.ok(response.headers.get('ratelimit-policy') || response.headers.get('ratelimit'));
});

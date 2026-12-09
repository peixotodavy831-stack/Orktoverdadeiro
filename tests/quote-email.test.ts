import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { createDailyQuota } from '../backend/lib/daily-quota.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.QUOTE_EMAIL_DAILY_LIMIT = '2';

let USER_ID = '';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const QUOTE_ID = '33333333-3333-4333-8333-333333333333';

let server: TestServer;
let fake: FakeSupabase;
let token: string;
let sent: Array<Record<string, any>>;
let sendResult: { data: unknown; error: unknown };
let setSupabase: (admin: unknown, anon: unknown) => void;
let setResend: (client: unknown) => void;

before(async () => {
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  setSupabase = core.__testing.setSupabase; setResend = core.__testing.setResend;
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); });

function reset(quoteExtra: Record<string, unknown> = {}) {
  USER_ID = randomUUID(); // a fresh tenant per test keeps the in-memory quota isolated
  fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  fake.seed('profiles', [{ id: USER_ID, company_name: 'ACME <b>Ltda</b>', email: 'dono@example.com' }]);
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'draft', quote_number: 'Q-1', client_name: 'Ana', client_email: 'ana@example.com', total: 150, items: [{ name: '<img src=x onerror=alert(1)>', quantity: 1, unitPrice: 150, discount: 0 }], ...quoteExtra }]);
  setSupabase(fake, fake);
  sent = [];
  sendResult = { data: { id: 'em_1' }, error: null };
  setResend({ emails: { send: async (payload: Record<string, any>) => { sent.push(payload); return sendResult; } } });
}
beforeEach(() => reset());

const body = (to = 'ana@example.com') => ({ to, subject: 'Sua proposta', message: 'Olá <script>alert(1)</script>' });
const post = (payload: unknown, who: string | null = token) => fetch(`${server.baseUrl}/api/quotes/${QUOTE_ID}/email`, json(who, payload));

test('recipient other than the quote client_email is rejected without sending', async () => {
  const response = await post(body('vitima@example.com'));
  assert.equal(response.status, 403);
  assert.equal((await response.json() as { code: string }).code, 'recipient_not_allowed');
  assert.equal(sent.length, 0);
});

test('matching recipient (case-insensitive) is accepted and content is HTML-escaped', async () => {
  const response = await post(body('ANA@Example.com'));
  assert.equal(response.status, 200);
  assert.equal(sent.length, 1);
  const html = String(sent[0].html);
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('<b>Ltda</b>'), false);
  assert.match(html, /&lt;script&gt;/);
});

test('a quote without client_email binds the recipient on the first successful send', async () => {
  reset({ client_email: '' });
  assert.equal((await post(body('novo@example.com'))).status, 200);
  assert.equal(fake.rows('quotes')[0].client_email, 'novo@example.com');
  assert.equal((await post(body('outro@example.com'))).status, 403);
});

test('daily quota blocks the third e-mail and a failed send does not consume it', async () => {
  assert.equal((await post(body())).status, 200);
  sendResult = { data: null, error: { message: 'resend down' } };
  assert.equal((await post(body())).status, 502);
  sendResult = { data: { id: 'em_2' }, error: null };
  assert.equal((await post(body())).status, 200);
  const blocked = await post(body());
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json() as { code: string }).code, 'daily_email_limit');
});

test('another tenant cannot send a quote it does not own', async () => {
  const otherToken = fake.addUser(OTHER_ID);
  assert.equal((await post(body(), otherToken)).status, 404);
  assert.equal(sent.length, 0);
});

test('createDailyQuota resets on a new day and supports release', () => {
  let now = Date.parse('2026-12-09T15:00:00Z');
  const quota = createDailyQuota(() => 1, () => now);
  assert.equal(quota.tryConsume('u').allowed, true);
  assert.equal(quota.tryConsume('u').allowed, false);
  quota.release('u');
  assert.equal(quota.tryConsume('u').allowed, true);
  assert.equal(quota.tryConsume('u').allowed, false);
  now += 24 * 3600 * 1000;
  assert.equal(quota.tryConsume('u').allowed, true);
});

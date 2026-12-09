import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { maskEmail, maskPhone } from '../backend/lib/mask.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '1000';
process.env.PROPOSAL_RATE_LIMIT_MAX = '1000';

const QUOTE_ID = '33333333-3333-4333-8333-333333333333';
let USER_ID = '';
let server: TestServer;
let fake: FakeSupabase;
let token: string;
let sent: Array<Record<string, any>>;
let sendResult: { data: unknown; error: unknown };
let sendThrows = false;
let setSupabase: (admin: unknown, anon: unknown) => void;
let setResend: (client: unknown) => void;

const future = () => new Date(Date.now() + 5 * 86400000).toISOString();
const past = () => new Date(Date.now() - 86400000).toISOString();

before(async () => {
  const core = await import('../backend/core-app.js');
  const { createApiApp } = await import('../backend/app-factory.js');
  setSupabase = core.__testing.setSupabase; setResend = core.__testing.setResend;
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); });

function reset(quoteExtra: Record<string, unknown> = {}) {
  USER_ID = randomUUID();
  fake = new FakeSupabase();
  token = fake.addUser(USER_ID);
  fake.seed('profiles', [{ id: USER_ID, company_name: 'ACME', email: 'dono@example.com' }]);
  fake.seed('quotes', [{ id: QUOTE_ID, user_id: USER_ID, status: 'draft', quote_number: 'Q-1', client_name: 'Ana', client_phone: '11987654321', client_email: 'ana@example.com', total: 150, items: [{ name: 'Serviço', quantity: 1, unitPrice: 150, discount: 0 }], ...quoteExtra }]);
  setSupabase(fake, fake);
  sent = []; sendResult = { data: { id: 'em_1' }, error: null }; sendThrows = false;
  setResend({ emails: { send: async (payload: Record<string, any>) => { sent.push(payload); if (sendThrows) throw new Error('network'); return sendResult; } } });
}
beforeEach(() => reset());

const generate = () => fetch(`${server.baseUrl}/api/proposal/generate`, json(token, { quoteId: QUOTE_ID }));
const email = () => fetch(`${server.baseUrl}/api/quotes/${QUOTE_ID}/email`, json(token, { to: 'ana@example.com', subject: 'Proposta', message: 'Olá' }));
const seedProposal = (extra: Record<string, unknown> = {}) => fake.seed('proposals', [{ slug: 'AbCdEfGh', quote_id: QUOTE_ID, user_id: USER_ID, is_active: true, expires_at: future(), ...extra }])[0];

// ---- P-01 ----
test('generate on a draft creates one link, moves the quote to sent and is idempotent', async () => {
  const first = await (await generate()).json() as { slug: string; link: string };
  const second = await (await generate()).json() as { slug: string };
  assert.equal(second.slug, first.slug);
  assert.equal(fake.rows('proposals').length, 1);
  assert.equal(fake.rows('quotes')[0].status, 'sent');
  assert.match(first.link, new RegExp(`/p/${first.slug}$`));
});

test('generate on an approved quote does not regress the status and reuses the active slug', async () => {
  reset({ status: 'approved' });
  seedProposal();
  const body = await (await generate()).json() as { slug: string };
  assert.equal(body.slug, 'AbCdEfGh');
  assert.equal(fake.rows('quotes')[0].status, 'approved');
  assert.equal(fake.rows('proposals').length, 1);
});

test('generate creates a fresh slug when the previous one expired', async () => {
  seedProposal({ expires_at: past() });
  const body = await (await generate()).json() as { slug: string };
  assert.notEqual(body.slug, 'AbCdEfGh');
  assert.equal(fake.rows('proposals').length, 2); // the expired row stays as history; the new one is the valid link
});

test('e-mail on an approved quote keeps the status and the client link', async () => {
  reset({ status: 'approved' });
  seedProposal();
  const response = await email();
  assert.equal(response.status, 200);
  assert.equal(fake.rows('quotes')[0].status, 'approved');
  assert.equal(fake.rows('proposals').length, 1);
  assert.equal(fake.rows('proposals')[0].is_active, true);
  assert.match(String(sent[0].html), /\/p\/AbCdEfGh/);
});

test('a failed e-mail keeps the previous link valid and creates nothing', async () => {
  reset({ status: 'sent' });
  const old = seedProposal({ slug: 'OldLink2', expires_at: future() });
  sendResult = { data: null, error: { message: 'resend down' } };
  // the link the client already holds must survive a failing send untouched
  assert.equal((await email()).status, 502);
  assert.equal(fake.rows('proposals').find(row => row.id === old.id)!.is_active, true);
  assert.equal(fake.rows('proposals').length, 1);
  assert.equal(fake.rows('quotes')[0].status, 'sent');
});

test('a new slug is persisted only after the e-mail was accepted', async () => {
  reset({ status: 'draft' });
  fake.beforeNext('proposals', 'insert', () => assert.equal(sent.length, 1, 'e-mail must be sent before the proposal row exists'));
  const response = await email();
  assert.equal(response.status, 200);
  assert.equal(fake.rows('proposals').length, 1);
  assert.equal(fake.rows('quotes')[0].status, 'sent');
});

test('a failed send without an active link persists no new proposal and leaves the quote as draft', async () => {
  sendThrows = true;
  assert.equal((await email()).status, 502);
  assert.equal(fake.rows('proposals').length, 0);
  assert.equal(fake.rows('quotes')[0].status, 'draft');
});

// ---- P-03 ----
test('approval awaits both e-mails and escapes every interpolated value', async () => {
  reset({ status: 'sent', quote_number: '<b>Q1</b>' });
  fake.rows('profiles')[0].company_name = '<img src=x onerror=alert(1)>';
  seedProposal();
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh/approve`, json(null, { clientName: '<script>alert(1)</script>' }));
  assert.equal(response.status, 200);
  assert.equal(sent.length, 2, 'both notifications were delivered before the response');
  for (const mail of sent) {
    const html = String(mail.html);
    assert.equal(html.includes('<img'), false);
    assert.equal(html.includes('<script>'), false);
    assert.equal(html.includes('<b>Q1</b>'), false);
  }
  assert.equal(fake.rows('quotes')[0].status, 'approved');
});

test('an e-mail failure never undoes the approval', async () => {
  seedProposal();
  sendThrows = true;
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh/approve`, json(null, { clientName: 'Ana' }));
  assert.equal(response.status, 200);
  assert.equal(fake.rows('quotes')[0].status, 'approved');
});

test('approval rejects an oversized client name', async () => {
  seedProposal();
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh/approve`, json(null, { clientName: 'x'.repeat(500) }));
  assert.equal(response.status, 400);
  assert.equal(fake.rows('quotes')[0].status, 'draft');
});

// ---- P-04 ----
test('public proposal payload is no-store with masked contact data', async () => {
  seedProposal();
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json() as { quote: { client_phone: string; client_email: string; client_name: string; total: number } };
  assert.equal(body.quote.client_email.includes('ana@'), false);
  assert.match(body.quote.client_email, /^a\*+@example\.com$/);
  assert.equal(body.quote.client_phone.includes('987654'), false);
  assert.match(body.quote.client_phone, /21$/);
  assert.equal(body.quote.client_name, 'Ana');
  assert.equal(body.quote.total, 150);
});

test('unknown, malformed, inactive and expired slugs are indistinguishable', async () => {
  seedProposal({ slug: 'Inactive', is_active: false });
  seedProposal({ slug: 'Expired1', expires_at: past() });
  const answers = [];
  for (const slug of ['Unknown1', 'bad', 'Inactive', 'Expired1']) {
    for (const path of [`/api/proposal/${slug}`]) {
      const response = await fetch(`${server.baseUrl}${path}`);
      answers.push([response.status, await response.text(), response.headers.get('cache-control')]);
    }
    const viewed = await fetch(`${server.baseUrl}/api/proposal/${slug}/viewed`, json(null));
    answers.push([viewed.status, await viewed.text(), viewed.headers.get('cache-control')]);
  }
  const GET = answers.filter((_, index) => index % 2 === 0);
  const VIEWED = answers.filter((_, index) => index % 2 === 1);
  for (const group of [GET, VIEWED]) {
    assert.equal(group[0][0], 410);
    for (const answer of group) assert.deepEqual(answer, group[0]);
  }
});

test('masking helpers hide the identifying part', () => {
  assert.equal(maskEmail(''), '');
  assert.equal(maskEmail('joao@example.com'), 'j***@example.com');
  assert.equal(maskPhone('+55 (11) 98765-4321'), '***********21');
  assert.equal(maskPhone(null), '');
});

test('per-slug limiter exists on the public proposal GET (headers advertise a limit)', async () => {
  seedProposal();
  const response = await fetch(`${server.baseUrl}/api/proposal/AbCdEfGh`);
  assert.ok(response.headers.get('ratelimit') || response.headers.get('ratelimit-policy'));
});

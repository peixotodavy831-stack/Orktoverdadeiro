import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { normalizePhone, phoneLookupVariants } from '../backend/lib/phone.js';
import { FakeSupabase } from './helpers/fake-supabase.js';
import { json, listen, type TestServer } from './helpers/http.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '10000';
process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE = '10000';
process.env.WHATSAPP_WEBHOOK_SECRET = 'wa-secret';
process.env.WHATSAPP_TENANT_ID = USER_ID;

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
after(async () => { delete process.env.NODE_ENV; await server.close(); });
beforeEach(() => {
  delete process.env.NODE_ENV;
  fake = new FakeSupabase();
  fake.unique.orkto_messages = [['external_event_id']];
  token = fake.addUser(USER_ID);
  setSupabase(fake, fake);
});

const hook = (body: unknown) => fetch(`${server.baseUrl}/api/whatsapp/webhook`, json(null, body, 'POST', { 'x-orkto-webhook-secret': 'wa-secret' }));
const call = (path: string, body?: unknown, who: string | null = token) => fetch(`${server.baseUrl}${path}`, json(who, body ?? {}));
const stateSize = () => ['orkto_conversations', 'orkto_messages', 'orkto_approval_tasks'].map(table => fake.rows(table).length);

function seedPendingTask(ownerId = USER_ID) {
  const [conversation] = fake.seed('orkto_conversations', [{ user_id: ownerId, contact_name: 'Ana', contact_phone: '5511999999999', status: 'active', updated_at: '2026-01-01T00:00:00Z', last_message_at: '2026-01-01T00:00:00Z' }]);
  const [task] = fake.seed('orkto_approval_tasks', [{ conversation_id: conversation.id, task_type: 'response_suggestion', bot_name: 'Hunter', proposed_content: 'Olá, Ana!', status: 'pending' }]);
  return { conversation, task };
}

// ---------------- C-03 / C-04 / C-12 webhook ----------------
test('normalizePhone yields E.164 digits and rejects garbage', () => {
  assert.equal(normalizePhone('+55 (11) 99999-9999'), '5511999999999');
  assert.equal(normalizePhone('005511999999999'), '5511999999999');
  assert.equal(normalizePhone('12'), null);
  assert.equal(normalizePhone('1'.repeat(16)), null);
  assert.equal(normalizePhone(5511999999999), null);
  assert.deepEqual(phoneLookupVariants('5511999999999'), ['5511999999999', '+5511999999999']);
});

test('webhook stores the normalized phone, the provider event id, one task and an audit trail', async () => {
  const response = await hook({ from: '+55 11 99999-9999', message: 'Quero um orçamento', event_id: 'evt-1' });
  assert.equal(response.status, 200);
  const body = await response.json() as { conversation_id: string; approval_task_id: string };
  const [conversation] = fake.rows('orkto_conversations');
  assert.equal(conversation.contact_phone, '5511999999999');
  assert.equal(conversation.contact_name, '5511999999999', 'C-12: full number, no first character cut');
  const [message] = fake.rows('orkto_messages');
  assert.deepEqual([message.external_event_id, message.direction, message.sender_role], ['evt-1', 'incoming', 'contact']);
  assert.equal(fake.rows('orkto_approval_tasks').length, 1);
  assert.equal(body.conversation_id, conversation.id);
  assert.deepEqual(fake.rows('orkto_audit_log').map(row => row.event_type).sort(), ['approval.requested', 'message.received']);
  assert.ok(conversation.last_message_at && conversation.updated_at, 'C-04 timestamps set');
});

test('the same provider event delivered twice is a duplicate: 200, no new message or task', async () => {
  assert.equal((await hook({ from: '5511999999999', message: 'oi', id: 'evt-dup' })).status, 200);
  const before = stateSize();
  const again = await hook({ from: '5511999999999', message: 'oi', id: 'evt-dup' });
  assert.equal(again.status, 200);
  assert.equal((await again.json() as { duplicate: boolean }).duplicate, true);
  assert.deepEqual(stateSize(), before);
});

test('event ids are read from event_id, id or message_id', async () => {
  await hook({ from: '5511999999999', message: 'a', message_id: 'm-1' });
  await hook({ from: '5511999999999', message: 'b', event_id: 7 });
  assert.deepEqual(fake.rows('orkto_messages').map(row => row.external_event_id), ['m-1', '7']);
});

test('different phone formats and legacy "+" rows resolve to the same conversation (C-04 touches it)', async () => {
  const [legacy] = fake.seed('orkto_conversations', [{ user_id: USER_ID, contact_name: 'Ana', contact_phone: '+5511999999999', status: 'active', updated_at: '2020-01-01T00:00:00Z', last_message_at: '2020-01-01T00:00:00Z' }]);
  await hook({ from: '5511999999999', message: 'um' });
  await hook({ sender_number: '(55) 11 99999 9999', content: 'dois' });
  assert.equal(fake.rows('orkto_conversations').length, 1);
  assert.equal(fake.rows('orkto_messages').length, 2);
  assert.notEqual(fake.rows('orkto_conversations')[0].updated_at, '2020-01-01T00:00:00Z');
  assert.equal(fake.rows('orkto_conversations')[0].id, legacy.id);
});

test('a provider contact name is used when present', async () => {
  await hook({ from: '5511999999999', message: 'oi', contact_name: '  Maria Silva ' });
  assert.equal(fake.rows('orkto_conversations')[0].contact_name, 'Maria Silva');
});

test('invalid webhook bodies answer 400 and create no state', async () => {
  const bad: unknown[] = [
    { message: 'sem from' }, { from: 5511999999999, message: 'from numérico' }, { from: '5511999999999' },
    { from: '5511999999999', message: '   ' }, { from: '5511999999999', message: 'x'.repeat(4001) },
    { from: '123', message: 'curto demais' }, { from: '5511999999999', message: { nested: true } }, [],
  ];
  for (const body of bad) assert.equal((await hook(body)).status, 400, JSON.stringify(body)?.slice(0, 60));
  assert.deepEqual(stateSize(), [0, 0, 0]);
});

test('a failed message insert is a 500 and no task is created', async () => {
  fake.failNext('orkto_messages', 'insert');
  assert.equal((await hook({ from: '5511999999999', message: 'oi', event_id: 'e9' })).status, 500);
  assert.equal(fake.rows('orkto_approval_tasks').length, 0);
});

test('a failed task insert rolls the message back so the provider retry is processed', async () => {
  fake.failNext('orkto_approval_tasks', 'insert');
  assert.equal((await hook({ from: '5511999999999', message: 'oi', event_id: 'e10' })).status, 500);
  assert.equal(fake.rows('orkto_messages').length, 0);
  const retry = await hook({ from: '5511999999999', message: 'oi', event_id: 'e10' });
  assert.equal(retry.status, 200);
  assert.equal(fake.rows('orkto_messages').length, 1);
  assert.equal(fake.rows('orkto_approval_tasks').length, 1);
});

// ---------------- C-10 ----------------
test('without a database, production answers 503 on the conversation routes and webhook', async () => {
  process.env.NODE_ENV = 'production';
  setSupabase(null, fake);
  assert.equal((await hook({ from: '5511999999999', message: 'oi' })).status, 503);
  for (const path of ['/api/conversations', '/api/approval-tasks']) {
    const response = await fetch(`${server.baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json() as { code: string }).code, 'service_unavailable');
  }
  assert.equal((await call(`/api/conversations/${randomUUID()}/send`, { content: 'oi' })).status, 503);
});

test('outside production the in-memory fallback is kept for local development', async () => {
  setSupabase(null, fake);
  const response = await hook({ from: '5511988887777', message: 'oi', event_id: 'dev-1' });
  assert.equal(response.status, 200);
  const list = await fetch(`${server.baseUrl}/api/conversations`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(list.status, 200);
});

test('health reports degraded configuration instead of hiding it', async () => {
  setSupabase(null, null);
  const body = await (await fetch(`${server.baseUrl}/api/health`)).json() as { status: string; degraded: boolean; checks: { database: boolean } };
  assert.deepEqual([body.status, body.degraded, body.checks.database], ['ok', true, false]);
});

// ---------------- C-02 / C-09 approve & reject ----------------
test('approve moves the task, records exactly one outgoing message, touches the conversation and audits', async () => {
  const { conversation, task } = seedPendingTask();
  const response = await call(`/api/approval-tasks/${task.id}/approve`, { reason: 'ok' });
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { task: { status: string } }).task.status, 'approved');
  assert.deepEqual([fake.rows('orkto_approval_tasks')[0].status, fake.rows('orkto_approval_tasks')[0].decided_by], ['approved', USER_ID]);
  const messages = fake.rows('orkto_messages');
  assert.equal(messages.length, 1);
  assert.deepEqual([messages[0].direction, messages[0].content, messages[0].conversation_id], ['outgoing', 'Olá, Ana!', conversation.id]);
  assert.notEqual(fake.rows('orkto_conversations')[0].last_message_at, '2026-01-01T00:00:00Z');
  const [audit] = fake.rows('orkto_audit_log');
  assert.deepEqual([audit.event_type, audit.actor_type, audit.approval_task_id, audit.user_id], ['approval.approved', 'human', task.id, USER_ID]);
});

test('approving twice yields 409 and a single message', async () => {
  const { task } = seedPendingTask();
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 200);
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 409);
  assert.equal(fake.rows('orkto_messages').length, 1);
});

test('a concurrent winner between the read and the update turns the loser into a 409 with no message', async () => {
  const { task } = seedPendingTask();
  fake.beforeNext('orkto_approval_tasks', 'update', () => { fake.rows('orkto_approval_tasks')[0].status = 'approved'; });
  const response = await call(`/api/approval-tasks/${task.id}/approve`);
  assert.equal(response.status, 409);
  assert.equal(fake.rows('orkto_messages').length, 0);
});

test('if the message insert fails the task goes back to pending and the answer is 500', async () => {
  const { task } = seedPendingTask();
  fake.failNext('orkto_messages', 'insert');
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 500);
  const stored = fake.rows('orkto_approval_tasks')[0];
  assert.deepEqual([stored.status, stored.decided_at, stored.decided_by], ['pending', null, null]);
  assert.equal(fake.rows('orkto_messages').length, 0);
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 200, 'the operator can retry');
});

test('a failed task update is a 500 and creates nothing', async () => {
  const { task } = seedPendingTask();
  fake.failNext('orkto_approval_tasks', 'update');
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 500);
  assert.equal(fake.rows('orkto_messages').length, 0);
});

test('approve/reject never touch another tenant, unknown ids or malformed ids', async () => {
  const { task } = seedPendingTask(OTHER_ID);
  for (const action of ['approve', 'reject']) {
    assert.equal((await call(`/api/approval-tasks/${task.id}/${action}`)).status, 404);
    assert.equal((await call(`/api/approval-tasks/${randomUUID()}/${action}`)).status, 404);
    assert.equal((await call(`/api/approval-tasks/not-a-uuid/${action}`)).status, 404);
  }
  assert.equal(fake.rows('orkto_approval_tasks')[0].status, 'pending');
});

test('reject stores the reason, creates no message, audits, and is not repeatable', async () => {
  const { task } = seedPendingTask();
  const response = await call(`/api/approval-tasks/${task.id}/reject`, { reason: 'fora do tom' });
  assert.equal(response.status, 200);
  const stored = fake.rows('orkto_approval_tasks')[0];
  assert.deepEqual([stored.status, stored.decision_reason], ['rejected', 'fora do tom']);
  assert.equal(fake.rows('orkto_messages').length, 0);
  assert.equal(fake.rows('orkto_audit_log')[0].event_type, 'approval.rejected');
  assert.equal((await call(`/api/approval-tasks/${task.id}/reject`)).status, 409);
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 409);
});

test('a failing audit write never turns a completed approval into an error', async () => {
  const { task } = seedPendingTask();
  fake.failNext('orkto_audit_log', 'insert');
  assert.equal((await call(`/api/approval-tasks/${task.id}/approve`)).status, 200);
  assert.equal(fake.rows('orkto_audit_log').length, 0);
});

// ---------------- C-08 / C-11 send ----------------
test('send validates content, rejects closed/archived conversations and audits', async () => {
  const { conversation } = seedPendingTask();
  const path = `/api/conversations/${conversation.id}/send`;
  for (const content of ['', '   \n ', 'x'.repeat(4001), 42 as unknown as string]) assert.equal((await call(path, { content })).status, 400);
  assert.equal(fake.rows('orkto_messages').length, 0);

  const ok = await call(path, { content: '  Olá  ' });
  assert.equal(ok.status, 200);
  assert.equal(fake.rows('orkto_messages')[0].content, 'Olá');
  assert.equal(fake.rows('orkto_audit_log')[0].event_type, 'message.sent');

  for (const status of ['closed', 'archived']) {
    fake.rows('orkto_conversations')[0].status = status;
    const blocked = await call(path, { content: 'ainda aí?' });
    assert.equal(blocked.status, 409, status);
    assert.equal((await blocked.json() as { code: string }).code, 'conversation_closed');
  }
  assert.equal(fake.rows('orkto_messages').length, 1);
});

test('send: failed insert is a 500, malformed/foreign ids are 404', async () => {
  const { conversation } = seedPendingTask();
  fake.failNext('orkto_messages', 'insert');
  assert.equal((await call(`/api/conversations/${conversation.id}/send`, { content: 'oi' })).status, 500);
  assert.equal((await call('/api/conversations/not-a-uuid/send', { content: 'oi' })).status, 404);
  const foreign = seedPendingTask(OTHER_ID).conversation;
  assert.equal((await call(`/api/conversations/${foreign.id}/send`, { content: 'oi' })).status, 404);
  const detail = await fetch(`${server.baseUrl}/api/conversations/not-a-uuid`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(detail.status, 404);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  InboxApiError,
  approveTask,
  fetchApprovalTasks,
  fetchConversation,
  fetchConversations,
  parseApprovalTaskList,
  parseConversationDetail,
  parseConversationList,
  rejectTask,
  sendOperatorMessage,
  type InboxApiClient,
} from '../src/lib/inbox-api.ts';

// Linhas no formato real de backend/core-app.ts (snake_case)
const listRow = {
  id: 'c1',
  contact_name: 'Maria',
  contact_phone: '+5511999998888',
  status: 'open',
  source_channel: 'whatsapp',
  mood_state: 'yellow',
  last_message: 'Oi, quero orçamento',
  last_message_at: '2026-12-01T10:00:00Z',
  unread_count: 2,
  message_count: 5,
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const taskRow = {
  id: 't1',
  conversation_id: 'c1',
  task_type: 'response_suggestion',
  bot_name: 'hunter',
  proposed_content: 'Olá Maria, segue o orçamento.',
  reason: 'Primeiro contato',
  policy_applied: 'Hunter / Primeiro contato',
  status: 'pending',
  created_at: '2026-12-01T10:00:01Z',
  orkto_conversations: { id: 'c1', user_id: 'secret-tenant' },
};

test('lista: converte snake_case da API para os campos da UI', () => {
  const [c] = parseConversationList([listRow]);
  assert.equal(c.contactName, 'Maria');
  assert.equal(c.contactPhone, '+5511999998888');
  assert.equal(c.mood, 'yellow');
  assert.equal(c.unreadCount, 2);
  assert.equal(c.messageCount, 5);
  assert.equal(c.lastMessage, 'Oi, quero orçamento');
  assert.equal(c.lastMessageAt, '2026-12-01T10:00:00Z');
  // A lista não traz prioridade/risco: continuam desconhecidos (null), não 0
  assert.equal(c.priorityScore, null);
  assert.equal(c.riskScore, null);
});

test('lista: humor desconhecido vira neutral; numeric em string é convertido; nulos viram padrão', () => {
  const [c] = parseConversationList([
    { id: 'c2', contact_name: null, contact_phone: null, mood_state: 'purple', priority_score: '42.50', risk_score: null, unread_count: null },
  ]);
  assert.equal(c.mood, 'neutral');
  assert.equal(c.contactName, '');
  assert.equal(c.priorityScore, 42.5);
  assert.equal(c.unreadCount, 0);
  assert.equal(c.status, 'open');
});

test('lista: payload inválido gera erro explícito (não some em silêncio)', () => {
  assert.throws(() => parseConversationList({ error: 'x' }), InboxApiError);
  assert.throws(() => parseConversationList([{ contact_name: 'sem id' }]), /Resposta inesperada/);
});

test('detalhe: mensagens ordenadas, prioridade/risco do detalhe e tarefas mapeadas', () => {
  const d = parseConversationDetail({
    ...listRow,
    last_message: '',
    priority_score: 55,
    priority_reason: 'Pediu preço',
    risk_score: 10,
    messages: [
      { id: 'm2', conversation_id: 'c1', sender_role: 'operator', direction: 'outgoing', content: 'resposta', sent_at: '2026-12-01T10:05:00Z' },
      { id: 'm1', conversation_id: 'c1', sender_role: 'contact', direction: 'incoming', content: 'oi', sent_at: '2026-12-01T10:00:00Z', read_at: null },
    ],
    approval_tasks: [taskRow],
  });
  assert.deepEqual(d.messages.map(m => m.id), ['m1', 'm2']);
  assert.equal(d.messages[0].senderRole, 'contact');
  assert.equal(d.messages[1].direction, 'outgoing');
  assert.equal(d.priorityScore, 55);
  assert.equal(d.priorityReason, 'Pediu preço');
  assert.equal(d.riskScore, 10);
  assert.equal(d.lastMessage, 'resposta');
  assert.equal(d.approvalTasks[0].proposedContent, 'Olá Maria, segue o orçamento.');
});

test('detalhe: papel/direção fora do contrato não viram "enviado pelo operador"', () => {
  const d = parseConversationDetail({
    ...listRow,
    messages: [{ id: 'm1', sender_role: 'alien', direction: 'sideways', content: 'x', sent_at: '2026-12-01T10:00:00Z' }],
  });
  assert.equal(d.messages[0].senderRole, 'system');
  assert.equal(d.messages[0].direction, 'internal');
  assert.equal(d.messages[0].conversationId, 'c1');
});

test('aprovações: expõe proposed_content, reason, bot_name e policy_applied; descarta user_id aninhado', () => {
  const [t] = parseApprovalTaskList([taskRow]);
  assert.equal(t.proposedContent, 'Olá Maria, segue o orçamento.');
  assert.equal(t.reason, 'Primeiro contato');
  assert.equal(t.botName, 'hunter');
  assert.equal(t.policyApplied, 'Hunter / Primeiro contato');
  assert.equal(t.taskType, 'response_suggestion');
  assert.equal(t.conversationId, 'c1');
  assert.equal(t.status, 'pending');
  assert.ok(!('orkto_conversations' in t));
  assert.ok(!JSON.stringify(t).includes('secret-tenant'));
});

// ───────── HTTP ─────────

interface Call { url: string; init: RequestInit }
function makeClient(responses: Array<{ status: number; body?: unknown }>, token: string | null = 'jwt-123') {
  const calls: Call[] = [];
  const client: InboxApiClient = {
    getToken: async () => token,
    fetchImpl: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = responses.shift() ?? { status: 200, body: {} };
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch,
  };
  return { client, calls };
}

test('http: envia Bearer do Supabase e usa só rotas reais', async () => {
  const { client, calls } = makeClient([
    { status: 200, body: [listRow] },
    { status: 200, body: [taskRow] },
    { status: 200, body: { ...listRow, messages: [], approval_tasks: [] } },
  ]);
  await fetchConversations(client);
  await fetchApprovalTasks(client);
  await fetchConversation(client, 'c1');
  assert.deepEqual(calls.map(c => c.url), ['/api/conversations', '/api/approval-tasks', '/api/conversations/c1']);
  for (const c of calls) {
    assert.equal((c.init.headers as Record<string, string>).Authorization, 'Bearer jwt-123');
    assert.ok(!c.url.includes('/api/orkto/'));
  }
});

test('http: aprovar/rejeitar/enviar usam as rotas corretas (e nunca o webhook de entrada)', async () => {
  const { client, calls } = makeClient([{ status: 200 }, { status: 200 }, { status: 200 }]);
  await approveTask(client, 't1');
  await rejectTask(client, 't2');
  await sendOperatorMessage(client, 'c1', '  olá  ');
  assert.deepEqual(calls.map(c => [c.init.method, c.url]), [
    ['POST', '/api/approval-tasks/t1/approve'],
    ['POST', '/api/approval-tasks/t2/reject'],
    ['POST', '/api/conversations/c1/send'],
  ]);
  assert.deepEqual(JSON.parse(String(calls[2].init.body)), { content: 'olá' });
  assert.ok(calls.every(c => !c.url.includes('webhook')));
});

test('http: sem token não faz requisição e pede novo login', async () => {
  const { client, calls } = makeClient([], null);
  await assert.rejects(() => fetchConversations(client), (e: InboxApiError) => e.status === 401);
  assert.equal(calls.length, 0);
});

test('http: erros ficam visíveis com mensagem útil', async () => {
  const notFound = makeClient([{ status: 404, body: { error: 'Tarefa não encontrada' } }]);
  await assert.rejects(() => approveTask(notFound.client, 'x'), /Tarefa não encontrada/);

  const server = makeClient([{ status: 500, body: {} }]);
  await assert.rejects(() => fetchApprovalTasks(server.client), /Erro no servidor/);

  const expired = makeClient([{ status: 401, body: { error: 'jwt' } }]);
  await assert.rejects(() => fetchApprovalTasks(expired.client), /Sessão expirada/);

  const offline: InboxApiClient = { getToken: async () => 't', fetchImpl: (async () => { throw new TypeError('fail'); }) as unknown as typeof fetch };
  await assert.rejects(() => fetchApprovalTasks(offline), /Sem conexão/);
});

test('envio: mensagem vazia/longa é rejeitada antes de chamar a API', async () => {
  const { client, calls } = makeClient([]);
  await assert.rejects(() => sendOperatorMessage(client, 'c1', '   '), /Escreva uma mensagem/);
  await assert.rejects(() => sendOperatorMessage(client, 'c1', 'a'.repeat(4001)), /excede/);
  assert.equal(calls.length, 0);
});

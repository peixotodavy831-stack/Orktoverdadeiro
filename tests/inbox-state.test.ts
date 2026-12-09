import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InboxApprovalTask, InboxConversation } from '../src/lib/inbox-api.ts';
import {
  actionKey,
  addPending,
  availableFilters,
  checkReply,
  conversationTitle,
  countPendingApprovals,
  filterConversations,
  filterCounts,
  formatPhoneBR,
  formatRelativeTime,
  isTaskBusy,
  pendingApprovalsFor,
  removePending,
  shouldPoll,
} from '../src/lib/inbox-state.ts';

function conv(over: Partial<InboxConversation> = {}): InboxConversation {
  return {
    id: 'c1', contactName: 'Maria Souza', contactPhone: '+5511999998888', status: 'open', sourceChannel: 'whatsapp',
    mood: 'neutral', priorityScore: null, priorityReason: null, riskScore: null, lastMessage: 'quero orçamento',
    lastMessageAt: '2026-12-01T10:00:00Z', unreadCount: 0, messageCount: 1, createdAt: null, updatedAt: null, ...over,
  };
}
function task(over: Partial<InboxApprovalTask> = {}): InboxApprovalTask {
  return {
    id: 't1', conversationId: 'c1', taskType: 'response_suggestion', botName: 'hunter', proposedContent: 'x',
    reason: 'r', policyApplied: 'p', status: 'pending', createdAt: null, decidedAt: null, decisionReason: null, ...over,
  };
}

test('badge: conta só tarefas pendentes (length, não truthiness do array)', () => {
  assert.equal(countPendingApprovals([]), 0);
  assert.equal(countPendingApprovals([task(), task({ id: 't2', status: 'approved' }), task({ id: 't3' })]), 2);
  assert.deepEqual(pendingApprovalsFor([task(), task({ id: 't2', conversationId: 'c2' })], 'c2').map(t => t.id), ['t2']);
});

test('filtros: "não lidas" usa unreadCount; urgentes/risco só aparecem se a API trouxe o dado', () => {
  const list = [conv({ id: 'a', unreadCount: 3 }), conv({ id: 'b' })];
  assert.deepEqual(availableFilters(list), ['all', 'unread']);
  assert.deepEqual(filterConversations(list, 'unread').map(c => c.id), ['a']);
  assert.deepEqual(filterConversations(list, 'all').map(c => c.id), ['a', 'b']);

  const rich = [conv({ id: 'a', priorityScore: 80, riskScore: 0 }), conv({ id: 'b', priorityScore: 10, riskScore: 5 })];
  assert.deepEqual(availableFilters(rich), ['all', 'unread', 'urgent', 'risk']);
  assert.deepEqual(filterConversations(rich, 'urgent').map(c => c.id), ['a']);
  assert.deepEqual(filterConversations(rich, 'risk').map(c => c.id), ['b']);
  assert.deepEqual(filterCounts(rich), { all: 2, unread: 0, urgent: 1, risk: 1 });
});

test('busca: nome sem acento/caixa, telefone só dígitos, última mensagem', () => {
  const list = [conv({ id: 'a' }), conv({ id: 'b', contactName: 'João', contactPhone: '+5521988887777', lastMessage: 'boleto' })];
  assert.deepEqual(filterConversations(list, 'all', 'maría').map(c => c.id), ['a']);
  assert.deepEqual(filterConversations(list, 'all', 'JOAO').map(c => c.id), ['b']);
  assert.deepEqual(filterConversations(list, 'all', '(21) 98888').map(c => c.id), ['b']);
  assert.deepEqual(filterConversations(list, 'all', 'boleto').map(c => c.id), ['b']);
  assert.deepEqual(filterConversations(list, 'all', 'zzz'), []);
  assert.equal(filterConversations(list, 'all', '   ').length, 2);
});

test('duplo clique: chaves pendentes bloqueiam aprovar/rejeitar da mesma tarefa', () => {
  let pending: ReadonlySet<string> = new Set();
  assert.equal(isTaskBusy(pending, 't1'), false);
  pending = addPending(pending, actionKey('approve', 't1'));
  assert.equal(isTaskBusy(pending, 't1'), true);
  assert.equal(isTaskBusy(pending, 't2'), false);
  pending = removePending(pending, actionKey('approve', 't1'));
  assert.equal(isTaskBusy(pending, 't1'), false);
  // imutabilidade
  const base: ReadonlySet<string> = new Set(['x']);
  addPending(base, 'y');
  assert.equal(base.size, 1);
});

test('resposta do operador: trim, vazio, limite e envio em andamento', () => {
  assert.deepEqual(checkReply('  oi  ', false), { ok: true, content: 'oi' });
  assert.equal(checkReply('   ', false).ok, false);
  assert.equal(checkReply('a'.repeat(4001), false).ok, false);
  assert.equal(checkReply('oi', true).ok, false);
});

test('polling só com aba visível e Inbox habilitada', () => {
  assert.equal(shouldPoll(true, 'visible'), true);
  assert.equal(shouldPoll(true, 'hidden'), false);
  assert.equal(shouldPoll(false, 'visible'), false);
});

test('apresentação: título, telefone e tempo relativo', () => {
  assert.equal(conversationTitle({ contactName: '  ', contactPhone: '+5511999998888' }), '(11) 99999-8888');
  assert.equal(conversationTitle({ contactName: 'Ana', contactPhone: '1' }), 'Ana');
  assert.equal(conversationTitle({ contactName: '', contactPhone: '' }), 'Contato sem nome');
  assert.equal(formatPhoneBR('+5511999998888'), '(11) 99999-8888');
  const now = new Date('2026-12-01T12:00:00Z');
  assert.equal(formatRelativeTime(null, now), '');
  assert.equal(formatRelativeTime('lixo', now), '');
  assert.equal(formatRelativeTime('2026-12-01T11:59:40Z', now), 'agora');
  assert.equal(formatRelativeTime('2026-12-01T11:30:00Z', now), '30m atrás');
  assert.equal(formatRelativeTime('2026-12-01T09:00:00Z', now), '3h atrás');
});

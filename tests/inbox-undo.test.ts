import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InboxApprovalTask } from '../src/lib/inbox-api.ts';
import {
  UNDO_WINDOW_MS,
  allStaged,
  dueDecisions,
  pickActiveTask,
  remainingMs,
  remainingSeconds,
  shortcutFor,
  stageDecision,
  stagedLabel,
  undoDecision,
} from '../src/lib/inbox-undo.ts';

function task(id: string, status = 'pending'): InboxApprovalTask {
  return {
    id, conversationId: 'c1', taskType: 'response_suggestion', botName: 'WIA', proposedContent: 'x',
    reason: 'r', policyApplied: 'p', status, createdAt: null, decidedAt: null, decisionReason: null,
  };
}

test('desfazer: janela padrão é de 6 s e a decisão só vence ao fim dela', () => {
  assert.equal(UNDO_WINDOW_MS, 6000);
  const s = stageDecision(new Map(), 't1', 'approve', 1000);
  const d = s.get('t1')!;
  assert.equal(d.commitAt, 7000);
  assert.deepEqual(dueDecisions(s, 6999), []);
  assert.deepEqual(dueDecisions(s, 7000).map(x => x.taskId), ['t1']);
  assert.equal(remainingMs(d, 4000), 3000);
  assert.equal(remainingMs(d, 9000), 0);
});

test('desfazer: contagem exibida arredonda para cima e só chega a 0 quando vence', () => {
  const d = stageDecision(new Map(), 't1', 'reject', 0).get('t1')!;
  assert.equal(remainingSeconds(d, 0), 6);
  assert.equal(remainingSeconds(d, 100), 6);
  assert.equal(remainingSeconds(d, 5001), 1);
  assert.equal(remainingSeconds(d, 6000), 0);
});

test('desfazer: duplo clique não reagenda nem troca a decisão; undo remove sem tocar nas outras', () => {
  const a = stageDecision(new Map(), 't1', 'approve', 0);
  const b = stageDecision(a, 't1', 'reject', 3000);
  assert.equal(b.get('t1')!.kind, 'approve');
  assert.equal(b.get('t1')!.commitAt, 6000);
  const c = stageDecision(b, 't2', 'reject', 3000);
  const d = undoDecision(c, 't1');
  assert.deepEqual([...d.keys()], ['t2']);
  assert.deepEqual(allStaged(c).map(x => x.taskId).sort(), ['t1', 't2']);
  assert.ok(a.has('t1') && !a.has('t2'), 'funções puras: o mapa original não é alterado');
});

test('desfazer: texto para leitor de tela usa singular/plural', () => {
  assert.match(stagedLabel('approve', 6), /Aprovação registrada em 6 segundos/);
  assert.match(stagedLabel('reject', 1), /Rejeição registrada em 1 segundo\./);
});

test('atalhos: Enter aprova; Esc e R rejeitam', () => {
  assert.equal(shortcutFor({ key: 'Enter', target: { tagName: 'BODY' } }), 'approve');
  assert.equal(shortcutFor({ key: 'Escape', target: { tagName: 'DIV' } }), 'reject');
  assert.equal(shortcutFor({ key: 'r', target: { tagName: 'DIV' } }), 'reject');
  assert.equal(shortcutFor({ key: 'R', target: { tagName: 'DIV' } }), 'reject');
  assert.equal(shortcutFor({ key: 'a' }), null);
});

test('atalhos: não disparam ao digitar, com modificadores, repetindo tecla ou sobre botão (Enter nativo)', () => {
  assert.equal(shortcutFor({ key: 'r', target: { tagName: 'TEXTAREA' } }), null);
  assert.equal(shortcutFor({ key: 'Enter', target: { tagName: 'INPUT' } }), null);
  assert.equal(shortcutFor({ key: 'Enter', target: { tagName: 'DIV', isContentEditable: true } }), null);
  assert.equal(shortcutFor({ key: 'Enter', ctrlKey: true, target: { tagName: 'BODY' } }), null);
  assert.equal(shortcutFor({ key: 'r', metaKey: true }), null);
  assert.equal(shortcutFor({ key: 'Enter', repeat: true }), null);
  assert.equal(shortcutFor({ key: 'Enter', defaultPrevented: true }), null);
  assert.equal(shortcutFor({ key: 'Enter', target: { tagName: 'BUTTON' } }), null);
  assert.equal(shortcutFor({ key: 'Escape', target: { tagName: 'BUTTON' } }), 'reject');
});

test('cartão ativo: preferido se disponível; senão o primeiro pendente livre', () => {
  const tasks = [task('a'), task('b', 'approved'), task('c'), task('d')];
  const staged = stageDecision(new Map(), 'a', 'approve', 0);
  assert.equal(pickActiveTask(tasks, staged, () => false)?.id, 'c');
  assert.equal(pickActiveTask(tasks, staged, () => false, 'd')?.id, 'd');
  assert.equal(pickActiveTask(tasks, staged, () => false, 'a')?.id, 'c', 'preferido já agendado não é alvo');
  assert.equal(pickActiveTask(tasks, staged, id => id === 'c')?.id, 'd', 'em andamento não é alvo');
  assert.equal(pickActiveTask([task('x', 'rejected')], new Map(), () => false), null);
});

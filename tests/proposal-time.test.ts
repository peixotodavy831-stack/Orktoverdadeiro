import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatRemaining, isUrgent, remainingMs, shouldShowExpired } from '../src/lib/proposal-time.ts';

test('contador: urgência vem dos milissegundos, não do texto formatado (P-07)', () => {
  // "2 dias e 3 horas" fazia parseInt dar 2 (< 5) e pintar de vermelho
  const twoDaysThreeHours = 2 * 86_400_000 + 3 * 3_600_000;
  assert.equal(formatRemaining(twoDaysThreeHours), '2 dias e 3 horas');
  assert.equal(isUrgent(twoDaysThreeHours), false);
  assert.equal(isUrgent(4 * 60_000), true);
  assert.equal(isUrgent(5 * 60_000), false);
  assert.equal(isUrgent(0), false);
});

test('contador: formatos', () => {
  assert.equal(formatRemaining(0), '00:00');
  assert.equal(formatRemaining(-5), '00:00');
  assert.equal(formatRemaining(65_000), '01:05');
  assert.equal(formatRemaining(3_725_000), '1:02:05');
  assert.equal(formatRemaining(86_400_000 + 3_600_000), '1 dia e 1 hora');
});

test('remainingMs: nunca negativo e tolera data inválida', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(remainingMs('2026-12-01T12:01:00Z', now), 60_000);
  assert.equal(remainingMs('2026-12-01T11:00:00Z', now), 0);
  assert.equal(remainingMs('invalida', now), 0);
});

test('expiração não derruba a tela no meio do aceite/pagamento', () => {
  assert.equal(shouldShowExpired({ timeExpired: true, accepted: false, paymentInProgress: false }), true);
  assert.equal(shouldShowExpired({ timeExpired: true, accepted: true, paymentInProgress: false }), false);
  assert.equal(shouldShowExpired({ timeExpired: true, accepted: false, paymentInProgress: true }), false);
  assert.equal(shouldShowExpired({ timeExpired: false, accepted: false, paymentInProgress: false }), false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildQuoteEmail, quoteEmailUnavailableMessage, readQuoteEmailConfig } from '../backend/quote-email.js';

test('proposal e-mail stays off unless explicitly enabled', () => {
  const config = readQuoteEmailConfig({ RESEND_API_KEY: 're_live_key', RESEND_FROM: 'ORKTO <noreply@orkto.com>' });
  assert.equal(config.state, 'disabled');
  assert.equal(config.apiKey, undefined);
  assert.match(quoteEmailUnavailableMessage(config), /Envio externo de proposta está desativado/);
});

test('enabled proposal e-mail reports each missing or placeholder Resend setting', () => {
  assert.deepEqual(readQuoteEmailConfig({ ORKTO_QUOTE_EMAIL_ENABLED: 'true' }).missing, ['RESEND_API_KEY', 'RESEND_FROM']);
  assert.deepEqual(readQuoteEmailConfig({ ORKTO_QUOTE_EMAIL_ENABLED: 'true', RESEND_API_KEY: 're_...', RESEND_FROM: 'ORKTO <noreply@orkto.com>' }).missing, ['RESEND_API_KEY']);
  assert.deepEqual(readQuoteEmailConfig({ ORKTO_QUOTE_EMAIL_ENABLED: 'true', RESEND_API_KEY: 're_abc', RESEND_FROM: 'sem-arroba' }).missing, ['RESEND_FROM']);
  const missing = readQuoteEmailConfig({ ORKTO_QUOTE_EMAIL_ENABLED: 'true' });
  assert.equal(missing.state, 'configuration_required');
  assert.match(quoteEmailUnavailableMessage(missing), /Resend/);
  const ready = readQuoteEmailConfig({ ORKTO_QUOTE_EMAIL_ENABLED: 'TRUE', RESEND_API_KEY: ' re_abc ', RESEND_FROM: 'ORKTO <noreply@orkto.com>' });
  assert.equal(ready.state, 'configured_not_verified');
  assert.equal(ready.apiKey, 're_abc');
});

test('proposal e-mail swaps [LINK], escapes HTML and strips header injection', () => {
  const link = 'https://orkto.com/proposta-viva/abc';
  const email = buildQuoteEmail({ subject: 'Proposta\r\nBcc: x@y.z', message: 'Olá <b>Ana</b>\nVeja: [LINK]', link });
  assert.equal(email.subject, 'Proposta Bcc: x@y.z');
  assert.equal(email.text, `Olá <b>Ana</b>\nVeja: ${link}`);
  assert.ok(email.html.includes('Olá &lt;b&gt;Ana&lt;/b&gt;<br/>Veja: <a href="https://orkto.com/proposta-viva/abc"'));
  assert.ok(!email.html.includes('<b>Ana</b>'));
});

test('proposal e-mail appends the link when the user removed [LINK]', () => {
  const email = buildQuoteEmail({ subject: 'Proposta', message: 'Segue a proposta.', link: 'https://orkto.com/proposta-viva/x' });
  assert.ok(email.text.endsWith('\n\nhttps://orkto.com/proposta-viva/x'));
  assert.match(email.html, /Ver e aprovar a proposta/);
});

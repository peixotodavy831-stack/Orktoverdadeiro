import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { json, listen, type TestServer } from './helpers/http.js';

process.env.RESEND_API_KEY = 're_test';
process.env.API_RATE_LIMIT_MAX = '3';
process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE = '50';
process.env.WHATSAPP_WEBHOOK_SECRET = 'secret-a';

let server: TestServer;
before(async () => {
  const { createApiApp } = await import('../backend/app-factory.js');
  server = await listen(createApiApp({ env: {} }));
});
after(async () => { await server.close(); });

test('the rate limiter runs before the body parser (429 beats 413)', async () => {
  for (let index = 0; index < 3; index += 1) {
    const ok = await fetch(`${server.baseUrl}/api/waitlist`, json(null, { email: 'a@example.com' }));
    assert.notEqual(ok.status, 429);
  }
  const limited = await fetch(`${server.baseUrl}/api/waitlist`, json(null, { email: 'a@example.com', name: 'x'.repeat(300_000) }));
  assert.equal(limited.status, 429);
});

test('webhooks are outside the global limiter and have their own, higher limit', async () => {
  for (let index = 0; index < 10; index += 1) {
    const response = await fetch(`${server.baseUrl}/api/whatsapp/webhook`, json(null, { from: '5511999999999', message: 'oi' }, 'POST', { 'x-orkto-webhook-secret': 'wrong' }));
    assert.equal(response.status, 401, `request ${index}`);
  }
});

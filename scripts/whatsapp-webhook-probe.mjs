#!/usr/bin/env node
// Confere o webhook do WhatsApp já publicado, sem mandar mensagem a ninguém.
// Uso: META_APP_SECRET=... META_WEBHOOK_VERIFY_TOKEN=... node scripts/whatsapp-webhook-probe.mjs https://<projeto>.supabase.co/functions/v1/orkto-meta-webhook
// 1) Faz o desafio GET que a Meta faz ao salvar o callback.
// 2) Manda um POST assinado com HMAC para um número inexistente: prova que a assinatura
//    confere e que a função responde, sem criar conversa (o número não está vinculado).
import { createHmac, randomUUID } from 'node:crypto';

const url = process.argv[2];
const secret = process.env.META_APP_SECRET || '';
const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN || '';
if (!url || !/^https:\/\//.test(url) || !secret || !verifyToken) {
  console.error('Informe a URL https do webhook e as variáveis META_APP_SECRET e META_WEBHOOK_VERIFY_TOKEN.');
  process.exit(2);
}
let failed = false;
const challenge = randomUUID();
const get = await fetch(`${url}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=${challenge}`);
const echoed = await get.text();
if (get.status === 200 && echoed === challenge) console.log('OK  desafio da Meta (verify token confere)');
else { failed = true; console.log(`ERRO desafio: HTTP ${get.status}. Confira META_WEBHOOK_VERIFY_TOKEN nos secrets do Supabase.`); }

const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '100000000000000', changes: [{ field: 'messages', value: {
  metadata: { phone_number_id: '100000000000000' },
  messages: [{ id: `wamid.probe.${randomUUID()}`, from: '5500000000000', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'probe' } }],
} }] }] });
const post = await fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json',
  'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex') } });
const answer = await post.json().catch(() => null);
if (post.status === 200) console.log('OK  POST assinado aceito (META_APP_SECRET confere)');
else if (post.status === 401) { failed = true; console.log('ERRO assinatura recusada: o META_APP_SECRET dos secrets não é o do app Meta.'); }
else { failed = true; console.log(`ERRO POST: HTTP ${post.status} ${answer?.code || ''}. Veja os logs da função no Supabase.`); }
process.exit(failed ? 1 : 0);

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cssColorToHex, isDarkColor, previousNativeView } from '../src/lib/native-shell.ts';
import { conversationIdFromPush } from '../src/lib/native-push.ts';
import { fitWithin, shouldShrinkPhoto } from '../src/lib/image-shrink.ts';
import { pushDeviceRow, pushDeviceSchema } from '../backend/push-devices.ts';
import { fcmMessage, pushPreview, readServiceAccount } from '../supabase/functions/orkto-meta-webhook/push.ts';

test('cor da barra de status vem do fundo da tela', () => {
  assert.equal(cssColorToHex('rgb(11, 11, 11)'), '#0B0B0B');
  assert.equal(cssColorToHex('rgba(251, 251, 250, 0.95)'), '#FBFBFA');
  assert.equal(cssColorToHex('rgba(0, 0, 0, 0)'), null);
  assert.equal(cssColorToHex('#ff8a00'), '#FF8A00');
  assert.equal(isDarkColor('#0B0B0B'), true);
  assert.equal(isDarkColor('#FBFBFA'), false);
});

test('botão voltar do Android volta uma tela em vez de fechar o app', () => {
  assert.equal(previousNativeView('conversation', true), 'conversations');
  assert.equal(previousNativeView('quote_detail', true), 'quotes');
  assert.equal(previousNativeView('clients', true), 'dashboard');
  assert.equal(previousNativeView('dashboard', true), null);
  assert.equal(previousNativeView('auth', false), 'landing');
  assert.equal(previousNativeView('landing', false), null);
});

test('toque na notificação abre a conversa certa', () => {
  const id = '6f1d6c1e-8f1a-4b8e-9d1e-1c2b3a4d5e6f';
  assert.equal(conversationIdFromPush({ notification: { data: { conversation_id: id } } }), id);
  assert.equal(conversationIdFromPush({ notification: { data: { conversation_id: '../x' } } }), null);
  assert.equal(conversationIdFromPush(null), null);
});

test('foto da câmera é reduzida antes de ir para o WhatsApp', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  assert.equal(shouldShrinkPhoto({ type: 'image/jpeg', size: 4_000_000 }), true);
  assert.equal(shouldShrinkPhoto({ type: 'image/jpeg', size: 300_000 }), false);
  assert.equal(shouldShrinkPhoto({ type: 'application/pdf', size: 4_000_000 }), false);
});

test('registro do aparelho aceita só token válido do Firebase', () => {
  const token = 'dGVzdGU6APA91bH-abc_DEF.123456789';
  const parsed = pushDeviceSchema.parse({ token });
  assert.equal(parsed.platform, 'android');
  assert.equal(pushDeviceSchema.safeParse({ token: 'curto' }).success, false);
  assert.equal(pushDeviceSchema.safeParse({ token: token + ' <script>' }).success, false);
  assert.equal(pushDeviceSchema.safeParse({ token, platform: 'ios' }).success, false);
  const row = pushDeviceRow('user-1', parsed, new Date('2026-12-15T00:00:00Z'));
  assert.deepEqual(row, { token, user_id: 'user-1', platform: 'android', app_version: null, last_seen_at: '2026-12-15T00:00:00.000Z' });
});

test('notificação de mensagem nova leva a conversa e cabe na tela', () => {
  const msg = fcmMessage('tok', 'Maria', 'Oi, tudo bem?', 'conv-1');
  assert.equal(msg.message.data.conversation_id, 'conv-1');
  assert.equal(msg.message.android.notification.channel_id, 'mensagens');
  assert.equal(pushPreview('  oi\n\n tudo   bem '), 'oi tudo bem');
  assert.equal(Array.from(pushPreview('😀'.repeat(200))).length, 120);
  assert.equal(readServiceAccount(undefined), null);
  assert.equal(readServiceAccount('{"project_id":"p"}'), null);
  assert.equal(readServiceAccount('{"project_id":"p","client_email":"a@b","private_key":"k"}')?.project_id, 'p');
});

test('APK nova declara câmera, notificações e plugin próprio', async () => {
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(manifest, /default_notification_channel_id[\s\S]*mensagens/);
  const activity = await readFile('android/app/src/main/java/co/orkto/app/MainActivity.java', 'utf8');
  assert.match(activity, /registerPlugin\(OrktoShellPlugin\.class\)/);
  const settings = await readFile('android/capacitor.settings.gradle', 'utf8');
  assert.match(settings, /capacitor-push-notifications/);
  const gradle = await readFile('android/app/build.gradle', 'utf8');
  const version = JSON.parse(await readFile('public/download/app-version.json', 'utf8'));
  assert.equal(Number(/versionCode (\d+)/.exec(gradle)?.[1]), version.versionCode);
});

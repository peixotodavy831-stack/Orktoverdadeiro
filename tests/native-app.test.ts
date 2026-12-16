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

test('app com telas dentro da APK: chamadas do servidor vão para o endereço público', async () => {
  const { toServerUrl, publicOrigin, DEFAULT_PUBLIC_ORIGIN } = await import('../src/lib/native-api-base.ts');
  assert.equal(toServerUrl('/api/health', 'https://orkto.vercel.app'), 'https://orkto.vercel.app/api/health');
  assert.equal(toServerUrl('/download/app-version.json', 'https://x.test'), 'https://x.test/download/app-version.json');
  assert.equal(toServerUrl('/icons/a.png', 'https://x.test'), '/icons/a.png');
  assert.equal(toServerUrl('https://outro.test/api/x', 'https://x.test'), 'https://outro.test/api/x');
  assert.equal(publicOrigin(''), DEFAULT_PUBLIC_ORIGIN);
  assert.equal(publicOrigin('https://app.orkto.test/qualquer/caminho'), 'https://app.orkto.test');
  assert.equal(publicOrigin('http://inseguro.test'), DEFAULT_PUBLIC_ORIGIN);
  assert.equal(publicOrigin('lixo'), DEFAULT_PUBLIC_ORIGIN);
});

test('puxar para atualizar: resistência e limite de disparo', async () => {
  const { pullDistance, shouldRefresh, PULL_MAX } = await import('../src/lib/use-pull-to-refresh.ts');
  assert.equal(pullDistance(-10), 0);
  assert.equal(pullDistance(40), 20);
  assert.equal(pullDistance(10_000), PULL_MAX);
  assert.equal(shouldRefresh(10), false);
  assert.equal(shouldRefresh(40), true);
});

test('capacitor: telas dentro da APK por padrão, site remoto só se pedido', async () => {
  const source = await readFile('capacitor.config.ts', 'utf8');
  assert.match(source, /ORKTO_SHELL_MODE/);
  assert.match(source, /'dist-app'/);
  assert.match(source, /androidScheme: 'https'/);
});

test('atualização ao vivo: só baixa pacote diferente e compatível com a APK instalada', async () => {
  const { parseWebManifest, shouldStageBundle } = await import('../src/lib/native-live-update.ts');
  const sha = 'a'.repeat(64);
  const ok = parseWebManifest({ webVersion: 'abc123', minVersionCode: 5, zip: '/download/web-bundle.zip', sha256: sha });
  assert.ok(ok);
  assert.equal(parseWebManifest({ webVersion: '../x', minVersionCode: 5, zip: '/a.zip', sha256: sha }), null);
  assert.equal(parseWebManifest({ webVersion: 'a', minVersionCode: 5, zip: '//evil.test/a.zip', sha256: sha }), null);
  assert.equal(parseWebManifest({ webVersion: 'a', minVersionCode: 5, zip: '/a.zip', sha256: 'curto' }), null);
  assert.equal(shouldStageBundle('velha', 5, ok), true);
  assert.equal(shouldStageBundle('abc123', 5, ok), false);
  assert.equal(shouldStageBundle('velha', 4, ok), false);
  assert.equal(shouldStageBundle('', 5, ok), false);
  assert.equal(shouldStageBundle('dev', 5, ok), false);
});

test('build do app gera pacote de atualização e a Vercel o publica', async () => {
  const script = await readFile('scripts/build-android-web.mjs', 'utf8');
  assert.match(script, /web-bundle\.zip/);
  assert.match(script, /web-version\.json/);
  assert.match(await readFile('vite.config.ts', 'utf8'), /build-android-web\.mjs', '--bundle', '--soft'/);
  const java = await readFile('android/app/src/main/java/co/orkto/app/OrktoShellPlugin.java', 'utf8');
  assert.match(java, /stageWebBundle/);
  assert.match(java, /BAD_HASH/);
  assert.match(java, /BAD_ENTRY/);
});

test('carrossel de cards: o da frente fica inteiro e os outros recuam', async () => {
  const { stackStyle } = await import('../src/product/ui/stack-carousel.tsx');
  const front = stackStyle(0, false);
  assert.equal(front.opacity, 1);
  assert.equal(front.zIndex, 10);
  const next = stackStyle(1, false);
  assert.ok(next.opacity < 1 && next.zIndex < front.zIndex);
  assert.match(next.transform, /scale\(0\.920\)/);
  assert.equal(stackStyle(5, false).zIndex, stackStyle(2, false).zIndex);
  assert.doesNotMatch(stackStyle(1, true).transform, /rotateY/);
});

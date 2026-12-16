import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

test('app Android tem tela própria sem conexão', async () => {
  const config = await readFile('capacitor.config.ts', 'utf8');
  assert.match(config, /errorPath:\s*'offline\.html'/);
  const offline = await readFile('capacitor-www/offline.html', 'utf8');
  assert.match(offline, /app-url\.js/);
  assert.match(offline, /addEventListener\('online'/);
  await access('capacitor-www/icon.png');
  assert.match(await readFile('capacitor-www/app-url.js', 'utf8'), /^window\.ORKTO_APP_URL = "https:\/\//);
});

test('abertura do app usa o fundo escuro do ORKTO', async () => {
  const styles = await readFile('android/app/src/main/res/values/styles.xml', 'utf8');
  const colors = await readFile('android/app/src/main/res/values/colors.xml', 'utf8');
  assert.match(styles, /windowSplashScreenBackground">@color\/orkto_background/);
  assert.match(styles, /postSplashScreenTheme">@style\/AppTheme\.NoActionBar/);
  assert.match(colors, /name="orkto_background">#0B0B0B/);
});

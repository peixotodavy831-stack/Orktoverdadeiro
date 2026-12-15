import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APK_DOWNLOAD_PATH, needsUpdate, parseManifest } from '../src/lib/native-update.js';
import { readFile } from 'node:fs/promises';

test('manifesto válido é lido', () => {
  assert.deepEqual(parseManifest({ versionCode: 3, versionName: '1.2', apk: '/download/orkto.apk' }),
    { versionCode: 3, versionName: '1.2', apk: '/download/orkto.apk' });
});

test('manifesto inválido é ignorado', () => {
  assert.equal(parseManifest(null), null);
  assert.equal(parseManifest({ versionCode: 'x' }), null);
  assert.equal(parseManifest({ versionCode: 0 }), null);
});

test('link da APK só pode ser do próprio site', () => {
  assert.equal(parseManifest({ versionCode: 2, apk: 'https://evil.example/x.apk' })?.apk, APK_DOWNLOAD_PATH);
  assert.equal(parseManifest({ versionCode: 2, apk: '//evil.example/x.apk' })?.apk, APK_DOWNLOAD_PATH);
});

test('só pede atualização quando a publicada é maior', () => {
  const latest = parseManifest({ versionCode: 3, versionName: '1.2' });
  assert.equal(needsUpdate('2', latest), true);
  assert.equal(needsUpdate('3', latest), false);
  assert.equal(needsUpdate('4', latest), false);
  assert.equal(needsUpdate(undefined, latest), false);
  assert.equal(needsUpdate('2', null), false);
});

test('manifesto publicado é coerente com o build.gradle', async () => {
  const manifest = parseManifest(JSON.parse(await readFile('public/download/app-version.json', 'utf8')));
  const gradle = await readFile('android/app/build.gradle', 'utf8');
  assert.ok(manifest);
  assert.match(gradle, new RegExp(`versionCode ${manifest.versionCode}\\b`));
  assert.match(gradle, new RegExp(`versionName "${manifest.versionName.replace('.', '\\.')}"`));
});

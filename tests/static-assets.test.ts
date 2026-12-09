import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mountProductionAssets } from '../backend/static-assets.js';

test('production serves app assets but never server source/maps, including encoded paths', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'orkto-static-test-'));
  await Promise.all(['index.html','server.cjs','server.cjs.map','bundle.js'].map(name => writeFile(path.join(directory,name), name)));
  const app = express();
  mountProductionAssets(app, directory);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address() as { port: number };
  try {
    for (const url of ['/server.cjs','/server.cjs.map','/%73erver.cjs','/server%2ecjs','/.env','/nested/server.cjs']) {
      assert.equal((await fetch(`http://127.0.0.1:${address.port}${url}`)).status, 404, url);
    }
    for (const url of ['/','/inbox','/bundle.js']) {
      assert.equal((await fetch(`http://127.0.0.1:${address.port}${url}`)).status, 200, url);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true });
  }
});

test('production static responses carry security headers and private links are noindex (S-13)', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'orkto-static-headers-'));
  await writeFile(path.join(directory, 'index.html'), 'index');
  const app = express();
  mountProductionAssets(app, directory);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  try {
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.match(home.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(home.headers.get('x-robots-tag'), null);
    for (const url of ['/p/abcd1234', '/proposta-viva/' + 'a'.repeat(32), '/orkto-wrapped/' + 'b'.repeat(32)]) {
      const response = await fetch(`http://127.0.0.1:${port}${url}`);
      assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive', url);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer', url);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true });
  }
});

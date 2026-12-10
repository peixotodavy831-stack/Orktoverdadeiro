import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_AUTH_REDIRECT, isNativeApp, parseAuthCallback } from '../src/lib/native-auth-callback.js';

test('ignora URLs que não são o retorno do login do app', () => {
  assert.deepEqual(parseAuthCallback('https://example.com/?code=abc'), { kind: 'ignored' });
});

test('lê o código PKCE do retorno', () => {
  assert.deepEqual(parseAuthCallback(`${NATIVE_AUTH_REDIRECT}?code=abc123`), { kind: 'code', code: 'abc123' });
});

test('lê tokens do fluxo implícito', () => {
  assert.deepEqual(parseAuthCallback(`${NATIVE_AUTH_REDIRECT}#access_token=a&refresh_token=r&token_type=bearer`),
    { kind: 'tokens', accessToken: 'a', refreshToken: 'r' });
});

test('repassa o erro do provedor', () => {
  assert.deepEqual(parseAuthCallback(`${NATIVE_AUTH_REDIRECT}?error=access_denied&error_description=Cancelado`),
    { kind: 'error', message: 'Cancelado' });
});

test('retorno sem credenciais vira erro', () => {
  assert.deepEqual(parseAuthCallback(NATIVE_AUTH_REDIRECT), { kind: 'error', message: 'missing_credentials' });
});

test('fora do app nativo não ativa o fluxo nativo', () => {
  assert.equal(isNativeApp(), false);
});

// Partes puras do login nativo (sem Supabase), para poder testar isoladamente.

export const NATIVE_AUTH_REDIRECT = 'co.orkto.app://auth-callback';

type Listener = { remove: () => Promise<void> | void };
type CapacitorBridge = {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: { addListener: (event: 'appUrlOpen', cb: (data: { url: string }) => void) => Promise<Listener> | Listener };
    Browser?: { open: (opts: { url: string }) => Promise<void>; close?: () => Promise<void> };
  };
};

export function bridge(): CapacitorBridge | undefined {
  return (globalThis as { Capacitor?: CapacitorBridge }).Capacitor;
}

export function isNativeApp(): boolean {
  try { return bridge()?.isNativePlatform?.() === true; } catch { return false; }
}

/** Abre a URL de OAuth no navegador do sistema (ou deixa o app interceptar a navegação). */
export async function openExternalAuthUrl(url: string): Promise<void> {
  const browser = bridge()?.Plugins?.Browser;
  if (browser) { await browser.open({ url }); return; }
  window.location.href = url;
}

export type AuthCallbackResult =
  | { kind: 'code'; code: string }
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'error'; message: string }
  | { kind: 'ignored' };

/** Lê o retorno do OAuth (PKCE `?code=` ou implícito `#access_token=`). */
export function parseAuthCallback(url: string): AuthCallbackResult {
  if (!url.startsWith(NATIVE_AUTH_REDIRECT)) return { kind: 'ignored' };
  let parsed: URL;
  try { parsed = new URL(url); } catch { return { kind: 'error', message: 'invalid_callback' }; }
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const error = parsed.searchParams.get('error_description') || hash.get('error_description')
    || parsed.searchParams.get('error') || hash.get('error');
  if (error) return { kind: 'error', message: error };
  const code = parsed.searchParams.get('code');
  if (code) return { kind: 'code', code };
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'tokens', accessToken, refreshToken };
  return { kind: 'error', message: 'missing_credentials' };
}

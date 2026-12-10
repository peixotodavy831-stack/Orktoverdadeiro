// Login com Google dentro do app Android (Capacitor).
//
// O app carrega o site remoto num WebView. O Google bloqueia OAuth dentro de
// WebView, então o login abre no navegador do sistema e volta para o app pelo
// link `co.orkto.app://auth-callback`. Os plugins nativos App e Browser são
// lidos de `window.Capacitor.Plugins`, que o próprio app injeta; no navegador
// comum nada disso existe e o fluxo web continua igual.

import { NATIVE_AUTH_REDIRECT, bridge, isNativeApp, openExternalAuthUrl, parseAuthCallback } from './native-auth-callback';

export { NATIVE_AUTH_REDIRECT, isNativeApp, parseAuthCallback };

let installed = false;

/** Escuta o retorno do login no app nativo. Não faz nada no navegador. */
export function installNativeAuthListener(): void {
  if (installed || !isNativeApp()) return;
  const app = bridge()?.Plugins?.App;
  if (!app) return;
  installed = true;
  void app.addListener('appUrlOpen', async ({ url }) => {
    const result = parseAuthCallback(url);
    if (result.kind === 'ignored') return;
    try { await bridge()?.Plugins?.Browser?.close?.(); } catch { /* o navegador pode já estar fechado */ }
    const { supabase } = await import('./supabase');
    if (result.kind === 'code') await supabase.auth.exchangeCodeForSession(result.code);
    else if (result.kind === 'tokens') await supabase.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
    else console.error('[ORKTO] Login com Google não concluído no app:', result.message);
    window.location.replace('/');
  });
}

type GoogleOptions = { scopes?: string; queryParams?: Record<string, string> };

/**
 * Inicia o login com Google. No navegador, mantém o redirecionamento web.
 * No app, volta por `co.orkto.app://auth-callback` e abre o Google fora do WebView.
 */
export async function startGoogleSignIn(webRedirectTo: string, options: GoogleOptions = {}): Promise<{ error: unknown }> {
  const { supabase } = await import('./supabase');
  if (!isNativeApp()) {
    return supabase.auth.signInWithOAuth({ provider: 'google', options: { ...options, redirectTo: webRedirectTo } });
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { ...options, redirectTo: NATIVE_AUTH_REDIRECT, skipBrowserRedirect: true },
  });
  if (error || !data?.url) return { error: error ?? new Error('OAUTH_URL_MISSING') };
  await openExternalAuthUrl(data.url);
  return { error: null };
}

// App Android com as telas dentro da APK (versão 1.4+).
//
// Nesse modo a página abre de `https://localhost` (dentro do aparelho) e o
// servidor do ORKTO continua na internet. Todas as chamadas relativas
// (`/api/...`, `/download/...`) precisam ir para o endereço público do ORKTO,
// e os links que a pessoa manda para clientes (proposta, convite) precisam usar
// o endereço público, nunca `localhost`. No navegador e no app antigo (que
// abria o site) nada muda.

import { isNativeApp } from './native-auth-callback.js';

export const DEFAULT_PUBLIC_ORIGIN = 'https://orkto.vercel.app';

const SERVER_PREFIXES = ['/api/', '/download/'];

/** Endereço público do ORKTO (build do app: VITE_API_BASE_URL). */
export function publicOrigin(configured?: string): string {
  const value = (configured ?? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ?? '').trim();
  try {
    const url = new URL(value || DEFAULT_PUBLIC_ORIGIN);
    if (url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1') return url.origin;
  } catch { /* usa o padrão */ }
  return DEFAULT_PUBLIC_ORIGIN;
}

/** true quando as telas estão dentro da APK (a página não vem do site). */
export function isBundledApp(locationLike: Pick<Location, 'hostname'> = window.location): boolean {
  return isNativeApp() && locationLike.hostname === 'localhost';
}

/** `/api/x` vira `https://…/api/x` no app com telas dentro; o resto fica igual. */
export function toServerUrl(input: string, base: string): string {
  return SERVER_PREFIXES.some(prefix => input.startsWith(prefix)) ? `${base}${input}` : input;
}

/** Origem para montar links públicos (propostas, convites, retorno de e-mail). */
export function shareOrigin(): string {
  return isBundledApp() ? publicOrigin() : window.location.origin;
}

let installed = false;

/** Faz o `fetch` do app falar com o servidor do ORKTO. Chamar antes de qualquer outra coisa. */
export function installNativeApiBase(): void {
  if (installed || !isBundledApp()) return;
  installed = true;
  const base = publicOrigin();
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') return original(toServerUrl(input, base), init);
    if (input instanceof URL) return original(input, init);
    // Request já montado: só reescreve se for relativo ao servidor.
    try {
      const url = new URL(input.url);
      if (url.origin === window.location.origin && SERVER_PREFIXES.some(prefix => url.pathname.startsWith(prefix))) {
        return original(new Request(`${base}${url.pathname}${url.search}`, input), init);
      }
    } catch { /* segue com o original */ }
    return original(input, init);
  };
}

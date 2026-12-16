// Aviso de versão nova do app Android.
//
// O app é uma casca que abre o site publicado, então telas e funções novas
// chegam sozinhas. Só mudanças nativas (ícone, permissões, plugins) pedem APK
// nova: quando /download/app-version.json anuncia um versionCode maior que o
// instalado, mostramos um aviso com o botão "Atualizar" que baixa a APK.
import { bridge, isNativeApp } from './native-auth-callback.js';
import { shareOrigin } from './native-api-base.js';

export const APP_VERSION_URL = '/download/app-version.json';
export const APK_DOWNLOAD_PATH = '/download/orkto.apk';
const DISMISS_KEY = 'orkto.native-update.dismissed';

export type AppVersionManifest = { versionCode: number; versionName: string; apk: string };

export function parseManifest(value: unknown): AppVersionManifest | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const versionCode = Number(v.versionCode);
  if (!Number.isInteger(versionCode) || versionCode < 1) return null;
  const apk = typeof v.apk === 'string' && v.apk.startsWith('/') && !v.apk.startsWith('//') ? v.apk : APK_DOWNLOAD_PATH;
  return { versionCode, versionName: typeof v.versionName === 'string' ? v.versionName : String(versionCode), apk };
}

/** true quando a versão publicada é mais nova que a instalada (build = versionCode do Android). */
export function needsUpdate(installedBuild: string | number | undefined, latest: AppVersionManifest | null): boolean {
  if (!latest) return false;
  const installed = Number(installedBuild);
  if (!Number.isFinite(installed)) return false;
  return latest.versionCode > installed;
}

type AppInfo = { build?: string; version?: string };
type AppPlugin = { getInfo?: () => Promise<AppInfo> };

async function installedInfo(): Promise<AppInfo | null> {
  const app = bridge()?.Plugins?.App as AppPlugin | undefined;
  if (!app?.getInfo) return null;
  try { return await app.getInfo(); } catch { return null; }
}

function showBanner(latest: AppVersionManifest) {
  if (document.getElementById('orkto-native-update')) return;
  const bar = document.createElement('div');
  bar.id = 'orkto-native-update';
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483000;display:flex;gap:8px;align-items:center;padding:12px 14px;border-radius:14px;background:#141414;color:#F5F5F5;box-shadow:0 8px 24px rgba(0,0,0,.4);font:500 14px/1.35 Inter,system-ui,sans-serif';
  const text = document.createElement('span');
  text.style.flex = '1';
  text.textContent = `Nova versão do app ORKTO (${latest.versionName}) disponível.`;
  const update = document.createElement('button');
  update.type = 'button';
  update.textContent = 'Atualizar';
  update.style.cssText = 'min-height:40px;padding:0 16px;border:0;border-radius:10px;background:#FF8A00;color:#0B0B0B;font:600 14px/1 inherit;font-family:inherit';
  update.onclick = () => {
    const url = new URL(latest.apk, shareOrigin()).toString();
    // O WebView não baixa arquivos; o navegador do sistema baixa e o Android instala por cima.
    const browser = bridge()?.Plugins?.Browser;
    if (browser) void browser.open({ url });
    else window.location.href = url;
  };
  const later = document.createElement('button');
  later.type = 'button';
  later.textContent = 'Depois';
  later.setAttribute('aria-label', 'Lembrar depois');
  later.style.cssText = 'min-height:40px;padding:0 10px;border:0;background:transparent;color:#B5B5B5;font:500 14px/1 inherit;font-family:inherit';
  later.onclick = () => {
    try { sessionStorage.setItem(DISMISS_KEY, String(latest.versionCode)); } catch { /* sem storage */ }
    bar.remove();
  };
  bar.append(text, update, later);
  document.body.appendChild(bar);
}

/** Confere uma vez por abertura do app. Fora do app Android não faz nada. */
export async function checkNativeUpdate(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const info = await installedInfo();
    if (!info) return;
    const response = await fetch(APP_VERSION_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const latest = parseManifest(await response.json());
    if (!needsUpdate(info.build, latest) || !latest) return;
    try { if (sessionStorage.getItem(DISMISS_KEY) === String(latest.versionCode)) return; } catch { /* segue */ }
    showBanner(latest);
  } catch { /* sem rede ou manifesto inválido: tenta na próxima abertura */ }
}

export function installNativeUpdateCheck(): void {
  if (!isNativeApp()) return;
  if (document.readyState === 'complete') void checkNativeUpdate();
  else window.addEventListener('load', () => void checkNativeUpdate(), { once: true });
}

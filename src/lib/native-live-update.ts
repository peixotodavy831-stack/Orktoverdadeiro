// Atualização ao vivo das telas dentro da APK (1.4+).
//
// O site publica, junto de cada versão, /download/web-version.json e web-bundle.zip
// (scripts/build-android-web.mjs). Ao abrir, o app compara com a versão das telas que
// está rodando (VITE_WEB_VERSION, gravada no build). Se houver uma mais nova e a APK
// instalada servir para ela, o app baixa em segundo plano, confere o SHA-256 e mostra
// "Aplicar agora". Sem tocar, vale na próxima abertura.
import { bridge, isNativeApp } from './native-auth-callback.js';
import { isBundledApp, publicOrigin } from './native-api-base.js';
import { shellPlugin } from './native-shell.js';

export type WebManifest = { webVersion: string; minVersionCode: number; zip: string; sha256: string };

export function parseWebManifest(value: unknown): WebManifest | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const webVersion = typeof v.webVersion === 'string' ? v.webVersion : '';
  const sha256 = typeof v.sha256 === 'string' ? v.sha256 : '';
  const minVersionCode = Number(v.minVersionCode);
  const zip = typeof v.zip === 'string' && v.zip.startsWith('/') && !v.zip.startsWith('//') ? v.zip : '';
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(webVersion) || !/^[0-9a-f]{64}$/i.test(sha256) || !Number.isInteger(minVersionCode) || !zip) return null;
  return { webVersion, minVersionCode, zip, sha256 };
}

/** Baixa só se for diferente da que está rodando e a APK instalada for nova o bastante. */
export function shouldStageBundle(current: string, installedBuild: number, manifest: WebManifest | null): boolean {
  if (!manifest || !current || current === 'dev') return false;
  if (!Number.isFinite(installedBuild) || installedBuild < manifest.minVersionCode) return false;
  return manifest.webVersion !== current;
}

export function currentWebVersion(): string {
  return ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_WEB_VERSION ?? '').trim();
}

function toast(text: string, action?: { label: string; run: () => void }) {
  document.getElementById('orkto-live-update')?.remove();
  const bar = document.createElement('div');
  bar.id = 'orkto-live-update';
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:2147483000;display:flex;gap:8px;align-items:center;padding:12px 14px;border-radius:14px;background:#141414;color:#F5F5F5;box-shadow:0 8px 24px rgba(0,0,0,.4);font:500 14px/1.35 Inter,system-ui,sans-serif';
  const span = document.createElement('span');
  span.style.flex = '1';
  span.textContent = text;
  bar.append(span);
  const close = (label: string, run: () => void, primary: boolean) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = `min-height:40px;padding:0 14px;border:0;border-radius:10px;font:600 14px/1 inherit;font-family:inherit;${primary ? 'background:#FF8A00;color:#0B0B0B' : 'background:transparent;color:#B5B5B5'}`;
    b.onclick = () => { bar.remove(); run(); };
    bar.append(b);
  };
  if (action) close(action.label, action.run, true);
  close(action ? 'Depois' : 'Ok', () => undefined, false);
  document.body.appendChild(bar);
}

export async function checkLiveUpdate(): Promise<void> {
  const shell = shellPlugin();
  if (!isBundledApp() || !shell?.stageWebBundle) return;
  // A tela abriu: o pacote em uso é considerado bom (evita voltar para a da APK).
  try { await shell.markWebBundleGood?.(); } catch { /* plugin antigo */ }
  try {
    const app = bridge()?.Plugins?.App as { getInfo?: () => Promise<{ build?: string }> } | undefined;
    const installed = Number((await app?.getInfo?.())?.build);
    const origin = publicOrigin();
    const response = await fetch(`${origin}/download/web-version.json`, { cache: 'no-store' });
    if (!response.ok) return;
    const manifest = parseWebManifest(await response.json());
    if (!manifest || !shouldStageBundle(currentWebVersion(), installed, manifest)) return;
    await shell.stageWebBundle({ url: new URL(manifest.zip, origin).toString(), version: manifest.webVersion, sha256: manifest.sha256, apply: false });
    toast('Atualização do ORKTO pronta.', {
      label: 'Aplicar agora',
      run: () => { void shell.applyWebBundle?.(); },
    });
  } catch { /* sem rede ou pacote inválido: tenta na próxima abertura */ }
}

export function installLiveUpdateCheck(): void {
  if (!isNativeApp()) return;
  if (document.readyState === 'complete') void checkLiveUpdate();
  else window.addEventListener('load', () => void checkLiveUpdate(), { once: true });
}

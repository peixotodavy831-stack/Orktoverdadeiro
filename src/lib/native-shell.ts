// Partes do app Android que fazem o ORKTO parecer app, não site.
//
// O app é uma casca nativa (Capacitor) que abre o site publicado. Os plugins
// nativos chegam em `window.Capacitor.Plugins`; no navegador comum nada disso
// existe e todas as funções daqui viram "não faz nada" (ou o comportamento web).

import { bridge, isNativeApp } from './native-auth-callback.js';

type Listener = { remove: () => Promise<void> | void };

type OrktoShellPlugin = {
  info?: () => Promise<{ pushConfigured?: boolean; sdk?: number }>;
  setSystemBars?: (opts: { color: string; dark: boolean }) => Promise<void>;
  haptic?: (opts: { kind: 'tick' | 'confirm' }) => Promise<void>;
  printHtml?: (opts: { html: string; jobName: string }) => Promise<void>;
  applyWebBundle?: () => Promise<void>;
  markWebBundleGood?: () => Promise<void>;
  webBundleInfo?: () => Promise<{ version?: string; apk?: number }>;
  stageWebBundle?: (opts: { url: string; version: string; sha256: string; apply: boolean }) => Promise<void>;
  saveFile?: (opts: { data: string; filename: string; mimeType: string }) => Promise<{ savedTo: 'downloads' | 'app'; opened: boolean }>;
};

type AppPlugin = {
  addListener?: (event: 'backButton', cb: (data: { canGoBack: boolean }) => void) => Promise<Listener> | Listener;
  minimizeApp?: () => Promise<void>;
};

type Plugins = { OrktoShell?: OrktoShellPlugin; App?: AppPlugin };

function plugins(): Plugins | undefined {
  return (bridge() as unknown as { Plugins?: Plugins } | undefined)?.Plugins;
}

export function shellPlugin(): OrktoShellPlugin | undefined {
  return isNativeApp() ? plugins()?.OrktoShell : undefined;
}

/** Marca o <html> com `orkto-native` para o CSS tirar o jeito de navegador. */
export function markNativeDocument(doc: Document = document): boolean {
  if (!isNativeApp()) return false;
  doc.documentElement.classList.add('orkto-native');
  return true;
}

// ---------- Barra de status ----------

/** Converte `rgb(r, g, b)` / `rgba(...)` em `#RRGGBB`. Transparente vira null. */
export function cssColorToHex(value: string | null | undefined): string | null {
  if (!value) return null;
  const hex = value.trim().match(/^#([0-9a-f]{6})$/i);
  if (hex) return `#${hex[1].toUpperCase()}`;
  const m = value.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
  if (!m) return null;
  if (m[4] !== undefined) {
    const alpha = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    if (!(alpha > 0.5)) return null;
  }
  return `#${[m[1], m[2], m[3]].map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** true quando a cor é escura (texto/ícones da barra devem ser claros). */
export function isDarkColor(hex: string): boolean {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
}

function backgroundAtTop(): string | null {
  let el: Element | null = document.elementFromPoint(Math.round(window.innerWidth / 2), 1);
  while (el) {
    const color = cssColorToHex(getComputedStyle(el).backgroundColor);
    if (color) return color;
    el = el.parentElement;
  }
  return cssColorToHex(getComputedStyle(document.body).backgroundColor);
}

let lastBars = '';

/** Pinta a barra de status com a cor do topo da tela (tema claro ou escuro). */
export function syncSystemBars(darkTheme: boolean): void {
  const shell = shellPlugin();
  if (!shell?.setSystemBars) return;
  requestAnimationFrame(() => {
    const color = backgroundAtTop() ?? (darkTheme ? '#0B0B0B' : '#FFFFFF');
    const dark = isDarkColor(color);
    const key = `${color}:${dark}`;
    if (key === lastBars) return;
    lastBars = key;
    shell.setSystemBars?.({ color, dark }).catch(() => { lastBars = ''; });
  });
}

// ---------- Botão voltar do Android ----------

let backInstalled = false;

/**
 * Botão voltar do Android. O ORKTO troca de tela sem mudar o endereço, então o
 * padrão do WebView (fechar o app) não serve: quem decide é `onBack`, que
 * devolve true quando voltou uma tela. Se não houver para onde voltar, o app
 * vai para segundo plano, como qualquer app nativo.
 */
export function installNativeBackButton(onBack: () => boolean): void {
  if (backInstalled || !isNativeApp()) return;
  const app = plugins()?.App;
  if (!app?.addListener) return;
  backInstalled = true;
  void app.addListener('backButton', () => {
    // Um diálogo aberto fecha primeiro (os diálogos do ORKTO fecham com Esc).
    const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
    const goBack = () => { if (!onBack()) void app.minimizeApp?.(); };
    if (dialog) {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      // Diálogo que não fecha com Esc não pode prender a pessoa: volta a tela.
      setTimeout(() => { if (dialog.isConnected) goBack(); }, 400);
      return;
    }
    goBack();
  });
}

// ---------- Arquivos ----------

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

export type SaveResult = 'downloads' | 'app' | 'browser';

/**
 * Salva um arquivo gerado pelo site. No navegador, baixa como sempre. No app,
 * o WebView não baixa sozinho: o arquivo vai para Downloads/ORKTO e abre no
 * app certo (PDF, imagem, planilha).
 */
export async function saveBlob(blob: Blob, filename: string): Promise<SaveResult> {
  const shell = shellPlugin();
  if (shell?.saveFile) {
    const data = await blobToBase64(blob);
    const result = await shell.saveFile({ data, filename, mimeType: blob.type || 'application/octet-stream' });
    return result.savedTo;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'browser';
}

/** O app nativo consegue abrir a câmera direto pelo seletor de arquivo. */
export function canCaptureWithCamera(): boolean {
  return isNativeApp() || /Android|iPhone|iPad/i.test(globalThis.navigator?.userAgent ?? '');
}

/** Para qual tela o botão voltar leva (null = não há tela anterior, o app minimiza). */
export function previousNativeView(view: string, signedIn: boolean): string | null {
  if (view === 'conversation') return 'conversations';
  if (view === 'quote_detail' || view === 'create_quote') return 'quotes';
  if (!signedIn) return view === 'auth' ? 'landing' : null;
  if (view === 'dashboard' || view === 'landing') return null;
  return 'dashboard';
}

// ---------- Imprimir / salvar PDF ----------

/** O app Android imprime pelo sistema (o WebView não abre janela de impressão). */
export function canPrintNatively(): boolean {
  return typeof shellPlugin()?.printHtml === 'function';
}

/** Abre a tela de impressão do Android com o HTML dado ("Salvar como PDF" incluso). */
export async function printHtml(html: string, jobName: string): Promise<boolean> {
  const shell = shellPlugin();
  if (!shell?.printHtml) return false;
  try { await shell.printHtml({ html, jobName }); return true; } catch { return false; }
}

// ---------- Toque (vibração leve) ----------

/** Vibração curta ao trocar de aba ou concluir algo. Só no app Android; no navegador não faz nada. */
export function hapticTap(kind: 'tick' | 'confirm' = 'tick'): void {
  const shell = shellPlugin();
  if (!shell?.haptic) return;
  void shell.haptic({ kind }).catch(() => undefined);
}

// ---------- Aviso de internet ----------

let offlineInstalled = false;

/** Faixa fina "Sem internet" enquanto o aparelho estiver offline. Funciona no app e no navegador. */
export function installOfflineNotice(doc: Document = document): void {
  if (offlineInstalled || typeof window === 'undefined') return;
  offlineInstalled = true;
  const id = 'orkto-offline-notice';
  const sync = () => {
    const existing = doc.getElementById(id);
    if (navigator.onLine) { existing?.remove(); return; }
    if (existing) return;
    const bar = doc.createElement('div');
    bar.id = id;
    bar.setAttribute('role', 'status');
    bar.textContent = 'Sem internet. Mostrando o que já carregou.';
    doc.body.appendChild(bar);
  };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
}

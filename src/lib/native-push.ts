// Notificação de mensagem nova do WhatsApp no app Android.
//
// Usa o plugin PushNotifications do Capacitor (Firebase Cloud Messaging). O
// aparelho registra o token pela API (POST /api/push/devices) e a função
// orkto-meta-webhook avisa quando chega mensagem. Tocar na notificação abre a
// conversa. Sem google-services.json na APK, nada disso liga (e nada quebra).

import { bridge, isNativeApp } from './native-auth-callback.js';
import { shellPlugin } from './native-shell.js';

type Listener = { remove: () => Promise<void> | void };
type PermissionStatus = { receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' };
type PushAction = { notification?: { data?: Record<string, unknown> } };
type PushPlugin = {
  checkPermissions: () => Promise<PermissionStatus>;
  requestPermissions: () => Promise<PermissionStatus>;
  register: () => Promise<void>;
  createChannel?: (channel: { id: string; name: string; description?: string; importance?: number; visibility?: number; vibration?: boolean }) => Promise<void>;
  addListener: (event: string, cb: (data: never) => void) => Promise<Listener> | Listener;
};

export const PUSH_CHANNEL_ID = 'mensagens';
export const OPEN_CONVERSATION_EVENT = 'orkto:open-conversation';

function pushPlugin(): PushPlugin | undefined {
  if (!isNativeApp()) return undefined;
  return (bridge() as unknown as { Plugins?: { PushNotifications?: PushPlugin } } | undefined)?.Plugins?.PushNotifications;
}

/** Lê o id da conversa que veio na notificação. */
export function conversationIdFromPush(action: PushAction | null | undefined): string | null {
  const value = action?.notification?.data?.conversation_id;
  return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

let pendingConversation: string | null = null;
let listenersInstalled = false;
let registeredToken: string | null = null;

/** Conversa pedida por uma notificação tocada antes da tela estar pronta. */
export function takePendingPushConversation(): string | null {
  const id = pendingConversation; pendingConversation = null; return id;
}

/** Escuta o toque na notificação desde a abertura do app (mesmo com o app fechado). */
export function installNativePushListeners(): void {
  const push = pushPlugin();
  if (!push || listenersInstalled) return;
  listenersInstalled = true;
  void push.addListener('pushNotificationActionPerformed', ((action: PushAction) => {
    const id = conversationIdFromPush(action);
    if (!id) return;
    pendingConversation = id;
    window.dispatchEvent(new CustomEvent(OPEN_CONVERSATION_EVENT, { detail: { conversationId: id } }));
  }) as (data: never) => void);
}

export type AccessTokenGetter = () => Promise<string | null | undefined>;
let getAccessToken: AccessTokenGetter = async () => null;

async function devicesRequest(method: 'POST' | 'DELETE', body: Record<string, unknown>): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  await fetch('/api/push/devices', {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
}

/**
 * Depois do login: pede permissão (Android 13+), registra o aparelho no
 * Firebase e guarda o token para a conta. Chamado de novo a cada abertura,
 * porque o token pode mudar.
 */
let enabling: Promise<'enabled' | 'denied' | 'unavailable'> | null = null;

export function enableNativePush(tokenGetter: AccessTokenGetter, appVersion?: string): Promise<'enabled' | 'denied' | 'unavailable'> {
  getAccessToken = tokenGetter;
  if (!enabling) enabling = doEnable(appVersion).catch(() => 'unavailable' as const).finally(() => { enabling = null; });
  return enabling;
}

let registrationListening = false;
let currentVersion: string | null = null;
let registrationWaiter: (() => void) | null = null;

async function doEnable(appVersion?: string): Promise<'enabled' | 'denied' | 'unavailable'> {
  const push = pushPlugin();
  if (!push) return 'unavailable';
  const info = await shellPlugin()?.info?.().catch(() => null);
  if (!info?.pushConfigured) return 'unavailable';
  let status = await push.checkPermissions();
  if (status.receive === 'prompt' || status.receive === 'prompt-with-rationale') status = await push.requestPermissions();
  if (status.receive !== 'granted') return 'denied';
  await push.createChannel?.({ id: PUSH_CHANNEL_ID, name: 'Mensagens', description: 'Mensagens novas do WhatsApp', importance: 4, visibility: 0, vibration: true }).catch(() => {});
  currentVersion = appVersion ?? null;
  if (!registrationListening) {
    registrationListening = true;
    // O Firebase pode trocar o token a qualquer hora: sempre salva o mais novo.
    void push.addListener('registration', (async ({ value }: { value: string }) => {
      registeredToken = value;
      try { await devicesRequest('POST', { token: value, platform: 'android', appVersion: currentVersion }); }
      finally { registrationWaiter?.(); }
    }) as unknown as (data: never) => void);
    void push.addListener('registrationError', (() => registrationWaiter?.()) as (data: never) => void);
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; registrationWaiter = null; resolve(); } };
    registrationWaiter = finish;
    void push.register().catch(finish);
    setTimeout(finish, 15_000);
  });
  return registeredToken ? 'enabled' : 'unavailable';
}

/** Ao sair da conta, o aparelho para de receber avisos dela. */
export async function disableNativePush(tokenGetter: AccessTokenGetter = getAccessToken): Promise<void> {
  getAccessToken = tokenGetter;
  if (!registeredToken) return;
  const token = registeredToken; registeredToken = null;
  try { await devicesRequest('DELETE', { token }); } catch { /* sem rede: o token expira sozinho */ }
}

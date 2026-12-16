// Aviso no celular quando chega mensagem nova do WhatsApp (app Android, Firebase Cloud Messaging).
//
// Liga sozinho quando o segredo FCM_SERVICE_ACCOUNT_JSON (chave da conta de serviço do
// Firebase) existe nas Edge Functions. Sem ele, nada é enviado e o webhook segue igual.
// Nunca derruba o recebimento da mensagem: qualquer falha aqui só vira log.

type Admin = {
  from: (table: string) => any;
};

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export type InboundPush = { workspaceId: string; conversationId: string; preview: string };

/** Texto curto para a notificação (sem quebrar no meio de emoji, sem linhas extras). */
export function pushPreview(text: string, max = 120): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : clean;
}

/** Mensagem do FCM HTTP v1 para um aparelho. */
export function fcmMessage(token: string, title: string, body: string, conversationId: string) {
  return {
    message: {
      token,
      notification: { title, body },
      data: { conversation_id: conversationId, kind: 'whatsapp_inbound' },
      android: {
        priority: 'HIGH',
        notification: { channel_id: 'mensagens', tag: `conversa-${conversationId}`, icon: 'ic_stat_orkto', color: '#FF8A00' },
      },
    },
  };
}

export function readServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ServiceAccount>;
    if (typeof value.project_id === 'string' && typeof value.client_email === 'string' && typeof value.private_key === 'string') {
      return { project_id: value.project_id, client_email: value.client_email, private_key: value.private_key };
    }
  } catch { /* segredo malformado: push desligado */ }
  return null;
}

function base64url(bytes: Uint8Array | string): string {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let binary = '';
  for (const b of data) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const binary = atob(body);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${base64url(signature)}` }),
  });
  if (!response.ok) throw new Error(`FCM_AUTH_${response.status}`);
  const payload = await response.json() as { access_token: string; expires_in?: number };
  cachedToken = { value: payload.access_token, expiresAt: now + (payload.expires_in ?? 3600) };
  return payload.access_token;
}

/** Avisa os membros ativos do workspace. Tokens que o Firebase diz que morreram são apagados. */
export async function notifyInboundMessage(admin: Admin, input: InboundPush, rawAccount = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON')): Promise<number> {
  const account = readServiceAccount(rawAccount);
  if (!account) return 0;
  try {
    const { data: members } = await admin.from('orkto_workspace_members').select('user_id')
      .eq('workspace_id', input.workspaceId).eq('status', 'active');
    const userIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
    if (!userIds.length) return 0;
    const { data: devices } = await admin.from('orkto_push_devices').select('token').in('user_id', userIds);
    const tokens = (devices ?? []).map((d: { token: string }) => d.token);
    if (!tokens.length) return 0;
    const { data: conversation } = await admin.from('orkto_conversations').select('contact_name,contact_phone')
      .eq('id', input.conversationId).eq('workspace_id', input.workspaceId).maybeSingle();
    const title = conversation?.contact_name || conversation?.contact_phone || 'Mensagem nova no WhatsApp';
    const body = pushPreview(input.preview) || 'Nova mensagem';
    const bearer = await accessToken(account);
    let sent = 0;
    const dead: string[] = [];
    await Promise.all(tokens.map(async (token: string) => {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify(fcmMessage(token, title, body, input.conversationId)),
      }).catch(() => null);
      if (response?.ok) { sent++; return; }
      if (response && (response.status === 404 || response.status === 400)) {
        const text = await response.text().catch(() => '');
        if (/UNREGISTERED|INVALID_ARGUMENT/.test(text) && /registration|token/i.test(text)) dead.push(token);
      }
    }));
    if (dead.length) await admin.from('orkto_push_devices').delete().in('token', dead);
    return sent;
  } catch (error) {
    console.error('[orkto-meta-webhook] push falhou', error instanceof Error ? error.message : 'erro');
    return 0;
  }
}

const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function shouldPrepareWhatsAppReplyReview(input: {
  serviceMode: unknown;
  humanTakeover: unknown;
  messageType: unknown;
  receivedAt: unknown;
  now?: number;
}): boolean {
  if (input.serviceMode !== 'assisted' && input.serviceMode !== 'controlled') return false;
  if (input.humanTakeover === true || input.messageType !== 'text' || typeof input.receivedAt !== 'string') return false;
  const receivedAt = Date.parse(input.receivedAt);
  const now = input.now ?? Date.now();
  return Number.isFinite(receivedAt) && receivedAt <= now && now - receivedAt < SERVICE_WINDOW_MS;
}

export async function stableWiaId(workspaceId: string, providerEventId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${workspaceId}\u0000${providerEventId}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const uuid = digest.slice(0, 16);
  // UUIDv8 reserves the format/version bits while keeping this ID deterministic.
  uuid[6] = (uuid[6] & 0x0f) | 0x80;
  uuid[8] = (uuid[8] & 0x3f) | 0x80;
  const hex = Array.from(uuid, value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function whatsappReplyReviewDraft() {
  return 'Olá! Recebemos sua mensagem. Pode confirmar o que você procura e o prazo desejado para que nossa equipe confira o próximo passo?';
}

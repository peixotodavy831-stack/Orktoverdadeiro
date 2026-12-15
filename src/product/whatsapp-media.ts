export type WhatsAppMediaReference = { media_id: string; mime_type: string | null; filename: string | null; caption: string | null };
export type WhatsAppMediaKind = 'image' | 'audio' | 'video' | 'document';

/** Só mídia com referência válida da Meta pode ser aberta. */
export function whatsappMediaReference(metadata: unknown): WhatsAppMediaReference | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const media = (metadata as Record<string, unknown>).media;
  if (!media || typeof media !== 'object' || Array.isArray(media)) return null;
  const m = media as Record<string, unknown>;
  if (typeof m.media_id !== 'string' || !m.media_id) return null;
  const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
  return { media_id: m.media_id, mime_type: text(m.mime_type), filename: text(m.filename), caption: text(m.caption) };
}

export function whatsappMediaKind(mime: string | null, providerType?: unknown): WhatsAppMediaKind {
  if (providerType === 'sticker' || mime?.startsWith('image/')) return 'image';
  if (mime?.startsWith('audio/') || providerType === 'audio') return 'audio';
  if (mime?.startsWith('video/') || providerType === 'video') return 'video';
  if (providerType === 'image') return 'image';
  return 'document';
}

export function whatsappMediaLabel(kind: WhatsAppMediaKind, filename: string | null): string {
  switch (kind) {
    case 'image': return 'Ver imagem';
    case 'audio': return 'Ouvir áudio';
    case 'video': return 'Ver vídeo';
    default: return filename ? `Baixar ${filename}` : 'Baixar documento';
  }
}

/** O aviso gravado no banco diz que o conteúdo não foi processado; com o botão de abrir, essa frase sobra. */
export function whatsappMediaContent(content: string): string {
  return content.replace(/ O conteúdo não foi processado pela ORKTO\. Solicite uma descrição em texto\./, '');
}

/** Mesma lista do servidor (meta-send.ts): o seletor de arquivo só oferece o que a Meta aceita. */
export const WHATSAPP_OUTBOUND_ACCEPT = [
  'image/jpeg', 'image/png', 'audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/amr', 'audio/ogg', 'video/mp4', 'video/3gpp',
  'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];
export const WHATSAPP_OUTBOUND_MAX_BYTES = 5 * 1024 * 1024;

/** Motivo em português para recusar o arquivo antes de subir, ou null se pode enviar. */
export function whatsappOutboundFileProblem(file: { type: string; size: number }): string | null {
  if (!WHATSAPP_OUTBOUND_ACCEPT.includes(file.type)) return 'O WhatsApp não aceita este tipo de arquivo. Use foto JPG/PNG, áudio, vídeo MP4, PDF ou documento do Office.';
  if (file.size < 1) return 'O arquivo está vazio.';
  if (file.size > WHATSAPP_OUTBOUND_MAX_BYTES) return 'O arquivo passa de 5 MB. Diminua o tamanho ou envie um link.';
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A WIA marca ações propostas com um prefixo; no compositor fica só o texto da mensagem. */
export function wiaReplyDraftText(draft: unknown): string {
  if (typeof draft !== 'string') return '';
  return draft.replace(/^Rascunho para revisão — nenhuma ação foi executada\.\s*/u, '').trim();
}

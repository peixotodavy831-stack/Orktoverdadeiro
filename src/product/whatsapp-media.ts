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

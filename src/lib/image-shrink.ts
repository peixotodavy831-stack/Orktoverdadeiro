// Foto de celular costuma passar de 5 MB (limite do envio pelo WhatsApp).
// Antes de enviar, reduz para no máximo 1600 px no lado maior, em JPEG.

export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_SHRINK_FROM_BYTES = 1_000_000;

/** Tamanho final mantendo a proporção, sem nunca aumentar a foto. */
export function fitWithin(width: number, height: number, maxSide = PHOTO_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > maxSide)) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function shouldShrinkPhoto(file: { type: string; size: number }): boolean {
  return (file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/heic')
    && file.size > PHOTO_SHRINK_FROM_BYTES;
}

/** Devolve a foto reduzida, ou a original se o aparelho não conseguir ler a imagem. */
export async function shrinkPhoto(file: File, maxSide = PHOTO_MAX_SIDE, quality = 0.82): Promise<File> {
  if (!shouldShrinkPhoto(file) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}

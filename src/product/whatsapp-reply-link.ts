/**
 * Link que abre o WhatsApp do próprio dono do negócio com a resposta já escrita.
 * Não envia nada: quem toca em "Enviar" é a pessoa, no aplicativo dela.
 * Não usa a API da Meta, então funciona sem número conectado e sem custo.
 */
const MIN_DIGITS = 10;
const MAX_DIGITS = 15;

export function whatsappPhoneDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const raw = phone.trim();
  const international = raw.startsWith('+') || raw.startsWith('00');
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('00')) digits = digits.slice(2);
  if (!international) {
    digits = digits.replace(/^0+/, '');
    // Número brasileiro sem código do país: DDD + 8 ou 9 dígitos.
    if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  }
  if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS) return null;
  return digits;
}

export function whatsappReplyLink(phone: string | null | undefined, text?: string | null): string | null {
  const digits = whatsappPhoneDigits(phone);
  if (!digits) return null;
  const message = (text ?? '').trim();
  return message ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : `https://wa.me/${digits}`;
}

// The WhatsApp text WIA wrote for a quote travels from "Nova proposta" to the quote
// detail, where the public link is generated. Session-only: it never leaves the device.
const key = (quoteId: string) => `orkto:wia-whatsapp:${quoteId}`;

export function saveWiaWhatsAppMessage(quoteId: string, message: string): void {
  try { if (message.trim()) window.sessionStorage.setItem(key(quoteId), message.trim().slice(0, 2000)); } catch { /* storage unavailable */ }
}

export function readWiaWhatsAppMessage(quoteId: string): string | null {
  try { return window.sessionStorage.getItem(key(quoteId)); } catch { return null; }
}

/** Appends the confirmed proposal link; without a link nothing is prepared. */
export function wiaWhatsAppText(message: string, link: string): string {
  return `${message.trim()}\n\n${link}`;
}

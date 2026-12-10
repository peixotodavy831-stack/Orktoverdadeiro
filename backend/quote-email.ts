// Proposal e-mail delivery through Resend.
//
// Sending is OFF unless the operator turns it on explicitly and provides the
// Resend credentials. Each missing piece maps to a clear, non-secret reason so
// the UI can say exactly what is pending instead of failing with a 500.

export type QuoteEmailState = 'disabled' | 'configuration_required' | 'configured_not_verified';

export interface QuoteEmailConfig {
  state: QuoteEmailState;
  missing: string[];
  apiKey?: string;
  from?: string;
}

const FROM_PATTERN = /^(?:[^<>\r\n]{1,80}\s)?<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/;

export function readQuoteEmailConfig(env: Record<string, string | undefined>): QuoteEmailConfig {
  if ((env.ORKTO_QUOTE_EMAIL_ENABLED || '').trim().toLowerCase() !== 'true') return { state: 'disabled', missing: ['ORKTO_QUOTE_EMAIL_ENABLED'] };
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.RESEND_FROM?.trim();
  const missing: string[] = [];
  if (!apiKey || apiKey === 're_...' || !apiKey.startsWith('re_')) missing.push('RESEND_API_KEY');
  if (!from || !FROM_PATTERN.test(from)) missing.push('RESEND_FROM');
  if (missing.length) return { state: 'configuration_required', missing };
  return { state: 'configured_not_verified', missing: [], apiKey, from };
}

export function quoteEmailUnavailableMessage(config: QuoteEmailConfig): string {
  if (config.state === 'disabled') return 'Envio externo de proposta está desativado até configuração e aprovação do canal. Copie o link da proposta e envie pelo seu e-mail ou WhatsApp.';
  return 'O envio de e-mail ainda não está configurado no servidor (Resend). Copie o link da proposta e envie pelo seu e-mail ou WhatsApp.';
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export interface QuoteEmailContent { subject: string; text: string; html: string }

/** Builds the message from user text. `[LINK]` is replaced by the published proposal link; if absent, the link is appended. */
export function buildQuoteEmail(input: { subject: string; message: string; link: string }): QuoteEmailContent {
  const subject = input.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  const message = input.message.replace(/\r\n/g, '\n').trim();
  const hasPlaceholder = message.includes('[LINK]');
  const text = hasPlaceholder ? message.split('[LINK]').join(input.link) : `${message}\n\n${input.link}`;
  const safeLink = escapeHtml(input.link);
  const anchor = `<a href="${safeLink}" style="color:#FF9F1C;font-weight:bold">${safeLink}</a>`;
  const body = message.split('[LINK]').map(escapeHtml).join(anchor).replace(/\n/g, '<br/>');
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6">`
    + `<p>${body}</p>`
    + (hasPlaceholder ? '' : `<p><a href="${safeLink}" style="display:inline-block;padding:12px 24px;background:#10b981;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">Ver e aprovar a proposta</a></p>`)
    + `<p style="font-size:11px;color:#999">Enviado pelo ORKTO.</p></div>`;
  return { subject, text, html };
}

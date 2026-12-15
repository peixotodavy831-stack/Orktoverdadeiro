import type { Quote } from '../types';

/**
 * As três listas do Hoje, calculadas só a partir dos orçamentos já carregados.
 * Nada aqui grava, envia ou cobra: são listas para o técnico decidir o próximo passo.
 */
const DAY = 24 * 60 * 60 * 1000;
export const NO_REPLY_AFTER_DAYS = 2;
export const REMIND_AFTER_DAYS = 180;
export const RECENT_APPROVAL_DAYS = 30;

type DateLike = { toMillis(): number } | string | number | null | undefined;

export function toMillis(value: DateLike): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : null; }
  try { const ms = value.toMillis(); return Number.isFinite(ms) ? ms : null; } catch { return null; }
}

export interface TodayListItem {
  quote: Quote;
  /** Dias desde o evento que colocou o orçamento na lista. */
  days: number;
}

export interface TodayLists {
  /** Aprovados nos últimos 30 dias: combinar o pagamento. */
  toCollect: TodayListItem[];
  /** Enviados ou vistos há 2 dias ou mais, sem aprovação nem recusa. */
  toFollowUp: TodayListItem[];
  /** Clientes com serviço aprovado há 6 meses ou mais e nenhum orçamento depois disso. */
  toRemind: TodayListItem[];
}

const approvedAt = (quote: Quote) => toMillis(quote.approvedAt) ?? toMillis(quote.liveQuote?.acceptedAt) ?? (isApproved(quote) ? toMillis(quote.updatedAt) : null);
const isApproved = (quote: Quote) => quote.status === 'approved' || quote.liveQuote?.status === 'accepted';
const isClosed = (quote: Quote) => isApproved(quote) || quote.status === 'rejected' || quote.status === 'expired' || quote.liveQuote?.status === 'rejected' || quote.liveQuote?.status === 'expired' || quote.liveQuote?.status === 'revoked';
const clientKey = (quote: Quote) => (quote.customerId || quote.clientPhone?.replace(/\D/g, '') || quote.clientName || '').toString().trim().toLowerCase();
const daysSince = (ms: number, now: number) => Math.floor((now - ms) / DAY);

export function buildTodayLists(quotes: readonly Quote[], now: number = Date.now()): TodayLists {
  const toCollect: TodayListItem[] = [];
  const toFollowUp: TodayListItem[] = [];
  const latestByClient = new Map<string, number>();

  for (const quote of quotes) {
    const key = clientKey(quote);
    const created = toMillis(quote.createdAt) ?? 0;
    if (key) latestByClient.set(key, Math.max(latestByClient.get(key) ?? 0, created, approvedAt(quote) ?? 0));

    if (isApproved(quote)) {
      const at = approvedAt(quote);
      if (at != null && now - at <= RECENT_APPROVAL_DAYS * DAY) toCollect.push({ quote, days: daysSince(at, now) });
      continue;
    }
    if (isClosed(quote) || quote.status === 'draft') continue;
    const sent = toMillis(quote.sentAt) ?? toMillis(quote.liveQuote?.createdAt) ?? created;
    if (sent && now - sent >= NO_REPLY_AFTER_DAYS * DAY) toFollowUp.push({ quote, days: daysSince(sent, now) });
  }

  const remindByClient = new Map<string, TodayListItem>();
  for (const quote of quotes) {
    if (!isApproved(quote)) continue;
    const at = approvedAt(quote);
    const key = clientKey(quote);
    if (at == null || !key || now - at < REMIND_AFTER_DAYS * DAY) continue;
    if ((latestByClient.get(key) ?? 0) > at) continue; // já existe orçamento mais novo para esse cliente
    const current = remindByClient.get(key);
    if (!current || (approvedAt(current.quote) ?? 0) < at) remindByClient.set(key, { quote, days: daysSince(at, now) });
  }

  const oldestFirst = (a: TodayListItem, b: TodayListItem) => b.days - a.days;
  return {
    toCollect: toCollect.sort((a, b) => a.days - b.days),
    toFollowUp: toFollowUp.sort(oldestFirst),
    toRemind: [...remindByClient.values()].sort(oldestFirst),
  };
}

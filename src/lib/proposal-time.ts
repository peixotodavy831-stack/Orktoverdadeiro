// Contagem regressiva da proposta pública (ClientProposalView).
// Trabalha com milissegundos, nunca com texto formatado (P-07: parseInt("2 dias e 3 horas") dava 2).

export const URGENT_THRESHOLD_MS = 5 * 60_000;

export function remainingMs(expiresAt: string, now: number = Date.now()): number {
  const t = new Date(expiresAt).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, t - now);
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return '00:00';
  const DAY = 86_400_000;
  if (ms >= DAY) {
    const days = Math.floor(ms / DAY);
    const hours = Math.floor((ms % DAY) / 3_600_000);
    return `${days} ${days === 1 ? 'dia' : 'dias'} e ${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  }
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Vermelho só quando falta pouco (menos de 5 min), independentemente do formato do texto. */
export function isUrgent(ms: number): boolean {
  return ms > 0 && ms < URGENT_THRESHOLD_MS;
}

/**
 * A tela "Proposta Expirada" só substitui o conteúdo se o prazo acabou E o cliente ainda não
 * aceitou nem iniciou o pagamento. Depois do aceite, o prazo da proposta não deve derrubar a tela.
 */
export function shouldShowExpired(params: { timeExpired: boolean; accepted: boolean; paymentInProgress: boolean }): boolean {
  return params.timeExpired && !params.accepted && !params.paymentInProgress;
}

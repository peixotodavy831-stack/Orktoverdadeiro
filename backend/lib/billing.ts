const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PLAN_PRICES = { pro: 79, business: 299 } as const;
export type PaidPlan = keyof typeof PLAN_PRICES;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function billingReference(userId: string, plan: string) {
  return `orkto-plan:${userId}:${plan}`;
}

/**
 * Parses an Asaas externalReference. The user id MUST be a UUID: anything else (an
 * injection attempt, a legacy garbage value) yields an empty result instead of reaching
 * the database, where it would raise 22P02 and turn into a permanent 500 "poison event".
 */
export function parseBillingReference(value: unknown): { userId: string; plan: '' | PaidPlan } {
  if (typeof value !== 'string') return { userId: '', plan: '' };
  const match = /^orkto-plan:([^:]+):(pro|business)$/.exec(value);
  if (match) return isUuid(match[1]) ? { userId: match[1], plan: match[2] as PaidPlan } : { userId: '', plan: '' };
  return isUuid(value) ? { userId: value, plan: '' } : { userId: '', plan: '' };
}

/** Exact value -> plan map used only for legacy references that carry no plan. */
export function planFromSubscriptionValue(value: unknown): PaidPlan | null {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  for (const [plan, price] of Object.entries(PLAN_PRICES)) {
    if (Math.abs(price - amount) < 0.005) return plan as PaidPlan;
  }
  return null;
}

/**
 * Per-key daily quota kept in process memory.
 *
 * LIMITATION (serverless): each Vercel function instance has its own counter and
 * it is lost on cold start, so this is a best-effort brake against abuse, not an
 * exact accounting. TODO: persist usage (e.g. a `usage_counters` table or an
 * Upstash/Redis counter) once the SQL for it exists.
 */
export type DailyQuota = {
  tryConsume(key: string): { allowed: boolean; used: number; limit: number };
  release(key: string): void;
};

const BRAZIL_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

export function createDailyQuota(getLimit: () => number, now: () => number = Date.now): DailyQuota {
  const usage = new Map<string, { day: string; count: number }>();
  const today = () => BRAZIL_DAY.format(new Date(now()));
  return {
    tryConsume(key) {
      const day = today();
      if (usage.size > 5000) for (const [entryKey, entry] of usage) if (entry.day !== day) usage.delete(entryKey);
      const limit = getLimit();
      const entry = usage.get(key);
      const current = entry && entry.day === day ? entry : { day, count: 0 };
      if (current.count >= limit) return { allowed: false, used: current.count, limit };
      current.count += 1;
      usage.set(key, current);
      return { allowed: true, used: current.count, limit };
    },
    release(key) {
      const entry = usage.get(key);
      if (entry && entry.count > 0) entry.count -= 1;
    },
  };
}

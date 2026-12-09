import crypto from 'node:crypto';

/**
 * Constant-time secret comparison that is safe for arbitrary bytes: both sides are
 * hashed to a fixed length first, so differing lengths or non-ASCII characters can
 * neither throw (RangeError) nor leak the length through timing.
 */
export function safeEqualSecret(received: unknown, expected: string | undefined | null): boolean {
  if (typeof received !== 'string' || !expected) return false;
  const a = crypto.createHash('sha256').update(received, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

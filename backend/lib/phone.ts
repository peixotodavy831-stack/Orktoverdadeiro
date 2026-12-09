/**
 * Normalizes a phone number to digits only in E.164 form (country code included, no "+",
 * no spaces/punctuation, no international "00" prefix). Returns null when the result cannot be
 * a valid E.164 number (8 to 15 digits), so "+55 11 99999-9999", "5511999999999" and
 * "(55) 11 99999 9999" all land on the same conversation.
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

/** Variants under which the same contact may already be stored (legacy rows kept the "+"). */
export function phoneLookupVariants(normalized: string): string[] {
  return [normalized, `+${normalized}`];
}

/** a***@example.com style masking for public payloads. */
export function maskEmail(value: unknown): string {
  const email = String(value ?? '').trim();
  const at = email.indexOf('@');
  if (!email || at < 1) return '';
  return `${email[0]}${'*'.repeat(Math.max(2, Math.min(6, at - 1)))}${email.slice(at)}`;
}

/** Keeps only the last two digits visible. */
export function maskPhone(value: unknown): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 4) return digits ? '*'.repeat(digits.length) : '';
  return `${'*'.repeat(Math.max(4, digits.length - 2))}${digits.slice(-2)}`;
}

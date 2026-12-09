type Env = NodeJS.ProcessEnv;

const DEFAULT_ORIGINS = [
  'http://localhost:3000', 'http://localhost:4173', 'http://localhost:5173',
  'https://orktoverdeiro.vercel.app', 'https://orkto.co', 'https://www.orkto.co',
  'https://orkto.vercel.app', 'https://project-ao409.vercel.app',
];

export function normalizeOrigin(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Static allow-list: built-in dev/legacy hosts + APP_URL + PUBLIC_SITE_URL + ALLOWED_ORIGINS (comma separated). */
export function buildAllowedOrigins(env: Env = process.env): Set<string> {
  const candidates = [
    ...DEFAULT_ORIGINS,
    env.APP_URL,
    env.PUBLIC_SITE_URL,
    ...(env.ALLOWED_ORIGINS || '').split(','),
  ];
  const origins = new Set<string>();
  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (origin) origins.add(origin);
  }
  return origins;
}

/**
 * Same-origin requests (Origin host equals the Host the request was sent to) are always
 * allowed: browsers attach `Origin` to same-origin POST/PUT/DELETE as well.
 */
export function isOriginAllowed(origin: string, requestHost: string | undefined, allowed: Set<string>): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowed.has(normalized)) return true;
  return Boolean(requestHost) && new URL(normalized).host.toLowerCase() === requestHost!.toLowerCase();
}

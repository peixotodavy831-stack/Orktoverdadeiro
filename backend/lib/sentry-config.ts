type Env = NodeJS.ProcessEnv;

export const DEFAULT_TRACES_SAMPLE_RATE = 0.05;

export function resolveTracesSampleRate(raw: string | undefined): number {
  const parsed = Number.parseFloat(raw ?? '');
  if (!Number.isFinite(parsed)) return DEFAULT_TRACES_SAMPLE_RATE;
  return Math.min(1, Math.max(0, parsed));
}

const SENSITIVE_HEADERS = ['authorization', 'cookie', 'x-orkto-webhook-secret', 'asaas-access-token', 'access_token'];

/** Strips request bodies, cookies and credential headers (PII/secrets) from Sentry events. */
export function scrubSentryEvent<T extends { request?: Record<string, any> }>(event: T): T {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    if (event.request.headers) {
      for (const header of Object.keys(event.request.headers)) {
        if (SENSITIVE_HEADERS.includes(header.toLowerCase())) delete event.request.headers[header];
      }
    }
  }
  return event;
}

/** Sentry is configured only through env: no DSN is shipped in code. Without SENTRY_DSN it stays disabled. */
export function buildSentryOptions(env: Env = process.env) {
  const dsn = env.SENTRY_DSN?.trim();
  return {
    dsn: dsn || undefined,
    enabled: Boolean(dsn),
    tracesSampleRate: resolveTracesSampleRate(env.SENTRY_TRACES_SAMPLE_RATE),
    sendDefaultPii: false,
    environment: env.SENTRY_ENVIRONMENT || env.VERCEL_ENV || env.RAILWAY_ENVIRONMENT || env.NODE_ENV || 'development',
  };
}

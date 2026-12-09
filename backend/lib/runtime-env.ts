type Env = NodeJS.ProcessEnv;

/**
 * Conservative "is this a production-like runtime?" check. ANY production signal
 * wins: NODE_ENV, VERCEL_ENV, RAILWAY_ENVIRONMENT (an environment named like
 * "production"/"prod") or a production Asaas environment. Used to gate demo
 * features and to forbid silent in-memory / mock fallbacks.
 */
export function isProductionLike(env: Env = process.env): boolean {
  const railway = env.RAILWAY_ENVIRONMENT?.trim().toLowerCase();
  return env.NODE_ENV === 'production'
    || env.VERCEL_ENV === 'production'
    || Boolean(railway && /^(production|prod|live)$/.test(railway))
    || env.ASAAS_ENVIRONMENT === 'production';
}

export function envFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export type DemoLoginConfig = {
  enabled: boolean;
  reason?: 'flag_disabled' | 'production' | 'missing_password';
  email?: string;
  password?: string;
};

/**
 * Demo login requires an explicit ENABLE_DEMO_LOGIN=true, a non-production
 * runtime and a password supplied through DEMO_LOGIN_PASSWORD (never in code).
 */
export function resolveDemoLogin(env: Env = process.env): DemoLoginConfig {
  if (env.ENABLE_DEMO_LOGIN?.trim().toLowerCase() !== 'true') return { enabled: false, reason: 'flag_disabled' };
  if (isProductionLike(env)) return { enabled: false, reason: 'production' };
  const password = env.DEMO_LOGIN_PASSWORD ?? '';
  if (password.length < 8) return { enabled: false, reason: 'missing_password' };
  return { enabled: true, email: env.DEMO_LOGIN_EMAIL?.trim() || 'demo@orkto.co', password };
}

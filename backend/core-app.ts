import * as Sentry from "@sentry/node";
import { Resend } from "resend";
import express from "express";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { z } from "zod";
import cors from "cors";
import helmet from "helmet";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import crypto from "crypto";
import { isProductionLike, resolveDemoLogin } from './lib/runtime-env.js';
import { normalizePhone, phoneLookupVariants } from './lib/phone.js';
import { createDailyQuota } from './lib/daily-quota.js';
import { buildAllowedOrigins, isOriginAllowed } from './lib/cors.js';
import { safeEqualSecret } from './lib/secrets.js';
import { PLAN_PRICES, billingReference, isUuid, parseBillingReference, planFromSubscriptionValue } from './lib/billing.js';
import { maskEmail, maskPhone } from './lib/mask.js';
import { buildSentryOptions, scrubSentryEvent } from './lib/sentry-config.js';
import { decideWithWia, WiaUnavailableError } from './wiaos/wia-service.js';
import { createT0ToolRegistry, SupabaseT0DataSource } from './wiaos/t0-tools.js';
import {
  createOwnerTenantContext,
  requireTenantContext,
  resolveWebhookTenantContext,
  type TenantContext,
} from './tenancy/tenant-context.js';

dotenv.config();

Sentry.init({
  ...buildSentryOptions(process.env),
  integrations: [Sentry.expressIntegration()],
  beforeSend: event => scrubSentryEvent(event),
});

// Resend is created on demand: a missing RESEND_API_KEY must disable e-mail
// features (503 on the routes that need it), never crash the whole API at import.
let resendClient: Resend | null = null;
let resendClientKey = '';
function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return null;
  if (!resendClient || resendClientKey !== key) {
    resendClient = new Resend(key);
    resendClientKey = key;
  }
  return resendClient;
}

const app = express();

app.get("/api/health", (_req, res) => {
  // `status` stays "ok" (smoke tests and uptime probes depend on it); `checks`/`degraded` expose
  // missing configuration instead of hiding it (C-10).
  const checks = { database: Boolean(supabase), auth: Boolean(supabaseClient), email: Boolean(process.env.RESEND_API_KEY?.trim()) };
  res.status(200).json({ status: "ok", service: "orkto", degraded: !checks.database || !checks.auth, checks });
});

app.get("/api/hermes/health", (_req, res) => {
  const mode = process.env.HERMES_ADAPTER_MODE === 'remote' ? 'remote' : 'mock';
  const connected = mode === 'remote' && Boolean(process.env.HERMES_API_URL);
  res.status(200).json({
    status: connected || mode === 'mock' ? 'ok' : 'degraded',
    component: 'hermes-adapter',
    mode,
    connected,
    readyForProduction: connected,
    message: mode === 'mock'
      ? 'HermesAdapter em homologação; nenhuma ação externa é executada.'
      : connected
        ? 'Endpoint remoto configurado.'
        : 'Defina HERMES_API_URL para habilitar o adaptador remoto.',
  });
});

// Vercel encaminha o IP original pelos headers de proxy. Confiar apenas no
// primeiro proxy mantém o rate limiter correto sem aceitar uma cadeia arbitrária.
app.set('trust proxy', 1);

// S-03/I-03: same-origin and the configured domains (APP_URL, PUBLIC_SITE_URL,
// ALLOWED_ORIGINS) are allowed; any other Origin gets a JSON 403 (never a 500).
// The allow-list is evaluated per request so env changes need no rebuild.
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && !isOriginAllowed(origin, req.get('host'), buildAllowedOrigins(process.env))) {
    return res.status(403).json({ error: 'Origem não permitida.', code: 'CORS_ORIGIN_DENIED' });
  }
  next();
});
app.use('/api', cors({ origin: true, credentials: true }));

app.use('/api', helmet());

// S-04/S-05: rate limiting runs BEFORE any body parsing so oversized/abusive requests
// are throttled before they cost CPU/memory. Webhooks (authenticated by shared secret)
// are excluded from the global limiter and get their own, higher one.
const WEBHOOK_PATHS = new Set(['/api/asaas/webhook', '/api/whatsapp/webhook']);
const requestPathname = (req: express.Request) => req.originalUrl.split('?')[0].replace(/\/+$/, '');
const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: positiveInt(process.env.API_RATE_LIMIT_MAX, 200),
  message: { error: 'Muitas requisições. Tente novamente em 15 minutos.' },
  standardHeaders: 'draft-7', legacyHeaders: false,
  skip: req => WEBHOOK_PATHS.has(requestPathname(req)),
  // Na Vercel usamos req.ip, já normalizado a partir de X-Forwarded-For.
  validate: { forwardedHeader: false },
});
app.use('/api/', globalLimiter);

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000, max: positiveInt(process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE, 600),
  message: { error: 'Muitas requisições de webhook.' },
  standardHeaders: 'draft-7', legacyHeaders: false,
  validate: { forwardedHeader: false },
});
app.use([...WEBHOOK_PATHS], webhookLimiter);

// Limiters keyed by IP + slug so one noisy visitor cannot burn the quota of a proposal link
// and one link cannot be used to spam Asaas charges (B-07 / P-04).
const slugKey = (req: express.Request) => `${ipKeyGenerator(req.ip || '')}:${String(req.params.slug || '')}`;
const proposalSlugLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: positiveInt(process.env.PROPOSAL_RATE_LIMIT_MAX, 120),
  keyGenerator: slugKey, message: { error: 'Muitas requisições para esta proposta. Tente novamente em alguns minutos.' },
  standardHeaders: 'draft-7', legacyHeaders: false, validate: { forwardedHeader: false },
});
const pixSlugLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: positiveInt(process.env.PIX_RATE_LIMIT_MAX, 10),
  keyGenerator: slugKey, message: { error: 'Muitas tentativas de gerar PIX. Tente novamente em alguns minutos.' },
  standardHeaders: 'draft-7', legacyHeaders: false, validate: { forwardedHeader: false },
});

// Public proposal payloads carry the client's data: never let a proxy/browser cache them.
app.use('/api/proposal', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Body size tiers: 100kb for public (unauthenticated) endpoints, 10mb only for the
// profile (logo/photo as data URLs), 1mb for the remaining authenticated routes.
const publicJson = express.json({ limit: '100kb' });
const profileJson = express.json({ limit: '10mb' });
const defaultJson = express.json({ limit: '1mb' });
const PUBLIC_PREFIXES = ['/api/proposal', '/api/waitlist', '/api/auth', '/api/asaas/webhook', '/api/whatsapp/webhook', '/api/quote/public'];
app.use((req, res, next) => {
  const pathname = requestPathname(req);
  if (req.method === 'PUT' && pathname === '/api/profile') return profileJson(req, res, next);
  if (PUBLIC_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) return publicJson(req, res, next);
  return defaultJson(req, res, next);
});

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Tipos auxiliares para corrigir lint estrito
declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email?: string };
      tenantContext?: TenantContext;
    }
  }
}

let supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null;
let supabaseClient = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;
let wiaToolRegistry = supabase ? createT0ToolRegistry(new SupabaseT0DataSource(supabase)) : null;

/**
 * Test seam: lets automated tests inject fake Supabase/Resend clients without
 * network access. Routes read these bindings at request time. Not used by the app.
 */
export const __testing = {
  setSupabase(admin: any, anon: any) {
    supabase = admin;
    supabaseClient = anon;
    wiaToolRegistry = admin ? createT0ToolRegistry(new SupabaseT0DataSource(admin)) : null;
  },
  setResend(client: any) {
    resendClient = client;
    resendClientKey = process.env.RESEND_API_KEY?.trim() || '';
  },
};

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Não autorizado. Faça login novamente.' });
  }
  const token = authHeader.split(' ')[1];
  if (!supabaseClient) {
    return res.status(503).json({ error: 'Serviço de autenticação indisponível.', code: 'service_unavailable' });
  }
  const { data: { user }, error } = await supabaseClient.auth.getUser(token);
  if (error || !user) {
    return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
  }
  req.user = user;
  req.tenantContext = createOwnerTenantContext(user.id);
  next();
}

const profileSchema = z.object({
  display_name: z.string().trim().min(1).max(120),
  email: z.string().email().max(254),
  photo_url: z.string().max(2_500_000).nullable().optional(),
  onboarding_completed: z.boolean().optional(),
  company_name: z.string().trim().min(1).max(160),
  tax_id: z.string().max(30).optional(),
  company_logo: z.string().max(2_500_000).optional(),
  whatsapp_number: z.string().max(40).optional(),
  whatsapp_template: z.string().max(4000).optional(),
  payment_info: z.string().max(1000).optional(),
  quote_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  address: z.string().max(300).optional(),
  profession: z.string().max(100).optional(),
  brand_name: z.string().max(160).optional(),
  brand_tone: z.enum(['formal', 'técnico', 'comercial', 'criativo']).optional(),
});

const wiaRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

app.post('/api/wia/decide', authenticate, async (req, res) => {
  const parsed = wiaRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Mensagem inválida.' });

  const tenantContext = requireTenantContext(req);
  const userId = tenantContext.tenantId;
  const traceId = crypto.randomUUID();
  try {
    let quotes: Array<{ id: string; total: number | string | null }> = [];
    let companyName: string | undefined;
    if (supabase) {
      const [quotesResult, profileResult] = await Promise.all([
        supabase.from('quotes').select('id,total').eq('user_id', tenantContext.tenantId).in('status', ['pending', 'sent', 'viewed']).limit(30),
        supabase.from('profiles').select('company_name').eq('id', userId).maybeSingle(),
      ]);
      if (!quotesResult.error) quotes = quotesResult.data || [];
      companyName = profileResult.data?.company_name || undefined;
    }

    const sourceIds = quotes.map(quote => `quote:${quote.id}`);
    const result = await decideWithWia({
      message: parsed.data.message,
      context: {
        openQuotes: quotes.length,
        pendingValue: quotes.reduce((sum, quote) => sum + Number(quote.total || 0), 0),
        clients: 0,
        companyName,
      },
      sourceIds,
      ...(wiaToolRegistry ? { toolRuntime: { registry: wiaToolRegistry, context: { tenant: tenantContext, traceId } } } : {}),
    });

    if (supabase) {
      const auditRows = [{
          user_id: userId, event_type: 'wia.decision.proposed', actor_type: 'bot', actor_id: 'wia', trace_id: traceId,
          event_data: { action: result.decision.action, reason_code: result.decision.reasonCode, requires_approval: result.decision.requiresApproval, mode: result.mode, path: result.path, fallback_reason: result.fallbackReason ?? null },
        }, ...result.toolExecutions.map(execution => ({
          user_id: userId, event_type: 'wia.tool.executed', actor_type: 'bot', actor_id: 'wia', trace_id: traceId,
          event_data: { tool: execution.toolName, status: execution.status, duration_ms: execution.durationMs, source_ids: execution.sourceIds, error: execution.error },
        }))];
      const writes: Array<{ label: string; run: PromiseLike<{ error?: { message?: string } | null }> }> = [
        { label: 'orkto_audit_log', run: supabase.from('orkto_audit_log').insert(auditRows) },
      ];
      if (result.path === 'model') writes.push({ label: 'orkto_model_usage', run: supabase.from('orkto_model_usage').insert({
          user_id: userId, trace_id: traceId, provider: result.usage.provider, model: result.usage.model,
          prompt_tokens: result.usage.promptTokens, completion_tokens: result.usage.completionTokens,
          total_tokens: result.usage.totalTokens, latency_ms: result.usage.latencyMs, mode: result.mode,
        }) });
      // W-05: supabase-js returns failures in `error` instead of throwing, so inspect every result.
      const settled = await Promise.allSettled(writes.map(write => write.run));
      settled.forEach((outcome, index) => {
        const failure = outcome.status === 'rejected' ? outcome.reason : outcome.value?.error;
        if (!failure) return;
        const detail = failure instanceof Error ? failure.message : failure?.message || String(failure);
        console.error(`[WiaOS] falha ao gravar ${writes[index].label} (trace ${traceId}):`, detail);
        Sentry.captureException(new Error(`WIA write failed: ${writes[index].label}: ${detail}`));
      });
    }

    return res.json({ success: true, traceId, ...result });
  } catch (error) {
    console.error('[WiaOS] falha ao decidir:', error instanceof Error ? error.message : 'erro desconhecido');
    if (error instanceof WiaUnavailableError) {
      return res.status(503).json({
        error: 'A WIA está indisponível: o provedor de IA não está configurado ou não respondeu. Nenhuma ação foi executada.',
        code: error.code, reason: error.reason, traceId,
      });
    }
    return res.status(503).json({ error: 'A WIA não conseguiu preparar uma resposta agora. Nenhuma ação foi executada.', traceId });
  }
});

app.put('/api/profile', authenticate, async (req, res) => {
  if (!supabase) return res.status(500).json({ error: 'Banco de dados indisponível.' });
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados da empresa inválidos.' });
  }
  try {
    const payload = Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined));
    const { data, error } = await supabase.from('profiles').upsert({
      id: requireTenantContext(req).tenantId,
      ...payload,
    }, { onConflict: 'id' }).select('id').single();
    if (error) throw error;
    return res.json({ success: true, id: data.id });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    return res.status(500).json({ error: 'Não foi possível salvar os dados da empresa.' });
  }
});

// ===== Protected quote routes =====
const ALLOWED_UPDATE_FIELDS = new Set([
  'client_name', 'client_phone', 'client_email', 'client_company',
  'client_vehicle_or_service', 'notes', 'items', 'taxes',
  'valid_value_days', 'payment_instructions', 'status',
]);

const FIELD_MAP_CAMEL_TO_SNAKE = {
  quoteNumber: 'quote_number', clientName: 'client_name', clientPhone: 'client_phone',
  clientEmail: 'client_email', clientCompany: 'client_company', clientVehicleOrService: 'client_vehicle_or_service',
  notes: 'notes', items: 'items', subtotal: 'subtotal', discountTotal: 'discount_total',
  taxes: 'taxes', total: 'total', validValueDays: 'valid_value_days', paymentInstructions: 'payment_instructions',
  status: 'status',
};

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function calculateQuoteMoney(rawItems, rawTaxes = 0) {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100) {
    throw new Error('Inclua entre 1 e 100 itens válidos no orçamento.');
  }

  let subtotal = 0;
  let discountTotal = 0;
  const items = rawItems.map((rawItem, index) => {
    const name = String(rawItem?.name || '').trim();
    const description = String(rawItem?.description || '').trim();
    const quantity = Number(rawItem?.quantity);
    const unitPrice = Number(rawItem?.unitPrice);
    const discount = Number(rawItem?.discount || 0);

    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) {
      throw new Error(`Revise os dados do item ${index + 1}.`);
    }

    const itemSubtotal = roundMoney(quantity * unitPrice);
    const itemDiscount = roundMoney(itemSubtotal * discount / 100);
    subtotal += itemSubtotal;
    discountTotal += itemDiscount;

    return {
      id: String(rawItem?.id || crypto.randomUUID()),
      name: name.slice(0, 160),
      description: description.slice(0, 2000),
      quantity,
      unitPrice: roundMoney(unitPrice),
      discount: roundMoney(discount),
    };
  });

  const taxes = Number(rawTaxes || 0);
  if (!Number.isFinite(taxes) || taxes < 0) throw new Error('Taxas devem ser um valor positivo.');

  return {
    items,
    subtotal: roundMoney(subtotal),
    discount_total: roundMoney(discountTotal),
    taxes: roundMoney(taxes),
    total: roundMoney(subtotal - discountTotal + taxes),
  };
}

function makeQuoteNumber() {
  const now = new Date();
  const date = now.toISOString().slice(2, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${date}-${suffix}`;
}

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]!));
}

// S-07: quote routes are always registered; without the Supabase env they answer 503
// (instead of a misleading 404 from the SPA/API fallback).
app.use('/api/quotes', (_req, res, next) => {
  if (!supabase || !supabaseClient) {
    return res.status(503).json({ error: 'Serviço de orçamentos indisponível. Tente novamente em instantes.', code: 'service_unavailable' });
  }
  next();
});

app.get("/api/quotes/list", authenticate, async (req, res) => {
  try {
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
    const limit = Math.min(500, Math.max(1, Number.parseInt(String(req.query.limit || '250'), 10) || 250));
    const tenantContext = requireTenantContext(req);
    const { data, error } = await supabase.from('quotes').select().eq('user_id', tenantContext.tenantId).or(`retention_expires_at.is.null,retention_expires_at.gt.${new Date().toISOString()}`).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

// S-09: the database trigger guard_quote_retention is the single authority for the
// active-quote limit per plan. These numbers are only used to word the 403 message.
const PLAN_QUOTE_LIMITS: Record<string, number> = { free: 5, pro: 50, business: 999 };
const isPlanLimitError = (error: { message?: string } | null | undefined) =>
  /limite de or[cç]amentos ativos/i.test(String(error?.message || ''));

app.post("/api/quotes", authenticate, async (req, res) => {
  try {
    const body = req.body || {};
    const userId = requireTenantContext(req).tenantId;

    const clientName = String(body.clientName || body.client_name || '').trim();
    const clientPhone = String(body.clientPhone || body.client_phone || '').trim();
    if (!clientName || !clientPhone) return res.status(400).json({ error: 'Nome e telefone do cliente são obrigatórios.' });

    const money = calculateQuoteMoney(body.items, body.taxes);
    const insertData: Record<string, any> = {
      user_id: userId,
      quote_number: makeQuoteNumber(),
      client_name: clientName.slice(0, 160),
      client_phone: clientPhone.slice(0, 40),
      ...money,
    };
    for (const [camel, snake] of Object.entries(FIELD_MAP_CAMEL_TO_SNAKE)) {
      if (['quoteNumber', 'items', 'subtotal', 'discountTotal', 'taxes', 'total'].includes(camel)) continue;
      if (body[camel] !== undefined) insertData[snake] = body[camel];
    }
    insertData.created_at = new Date().toISOString();
    insertData.updated_at = new Date().toISOString();
    const { data, error } = await supabase.from('quotes').insert([insertData]).select().single();
    if (error) {
      if (isPlanLimitError(error)) {
        const { data: profile } = await supabase.from('profiles').select('active_plan').eq('id', userId).maybeSingle();
        const plan = profile?.active_plan || 'free';
        const maxQuotes = PLAN_QUOTE_LIMITS[plan] || PLAN_QUOTE_LIMITS.free;
        return res.status(403).json({ error: `Limite de ${maxQuotes} propostas ativas atingido no plano ${plan}. Faça upgrade para criar mais.`, limitReached: true });
      }
      throw error;
    }
    res.json(data);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    const message = error instanceof Error ? error.message : '';
    res.status(message.includes('item') || message.includes('Taxas') ? 400 : 500).json({ error: message || 'Erro interno do servidor. Tente novamente.' });
  }
});

app.get("/api/quotes/detail/:quoteId", authenticate, async (req, res) => {
  try {
    const { quoteId } = req.params;
    const tenantContext = requireTenantContext(req);
    const { data, error } = await supabase.from('quotes').select().eq('id', quoteId).eq('user_id', tenantContext.tenantId).maybeSingle();
    if (error || !data) return res.status(404).json({ error: 'Orçamento não encontrado' });
    if (data.retention_expires_at && new Date(data.retention_expires_at).getTime() <= Date.now()) return res.status(410).json({ error: 'Orçamento expirado e indisponível.' });
    res.json(data);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

// S-08: the client may never set monetary totals. subtotal/discount_total/total are
// always recalculated on the server from `items` (+ `taxes`).
const QUOTE_STATUSES = ['draft', 'sent', 'viewed', 'pending', 'approved', 'rejected', 'expired'] as const;
const optionalText = (max: number) => z.string().trim().max(max).nullish();
const quoteUpdateSchema = z.object({
  client_name: z.string().trim().min(1).max(160).optional(),
  client_phone: z.string().trim().min(1).max(40).optional(),
  client_email: z.union([z.literal(''), z.string().trim().email().max(254)]).nullish(),
  client_company: optionalText(160),
  client_vehicle_or_service: optionalText(300),
  notes: optionalText(5000),
  items: z.array(z.unknown()).max(100).optional(),
  taxes: z.union([z.number(), z.string().regex(/^\d+(\.\d+)?$/).transform(Number)]).optional(),
  valid_value_days: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().min(1).max(365)).nullish(),
  payment_instructions: optionalText(2000),
  status: z.enum(QUOTE_STATUSES).optional(),
});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

app.put("/api/quotes/:quoteId", authenticate, async (req, res) => {
  try {
    const { quoteId } = req.params;
    if (!UUID_RE.test(quoteId)) return res.status(404).json({ error: 'Orçamento não encontrado' });
    const tenantContext = requireTenantContext(req);

    // Accept camelCase and snake_case keys; derived money fields are never copied.
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const incoming: Record<string, unknown> = {};
    for (const [camel, snake] of Object.entries(FIELD_MAP_CAMEL_TO_SNAKE)) {
      if (body[camel] !== undefined) incoming[snake] = body[camel];
    }
    for (const key of ALLOWED_UPDATE_FIELDS) {
      if (body[key] !== undefined) incoming[key] = body[key];
    }
    for (const derived of ['subtotal', 'discount_total', 'total']) delete incoming[derived];

    const parsed = quoteUpdateSchema.safeParse(incoming);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados do orçamento inválidos.' });
    }

    const { data: existing } = await supabase.from('quotes').select('user_id, items, taxes').eq('id', quoteId).eq('user_id', tenantContext.tenantId).maybeSingle();
    if (!existing) return res.status(404).json({ error: 'Orçamento não encontrado' });

    const updates: Record<string, any> = {};
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value !== undefined) updates[key] = value;
    }
    if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nenhum campo válido para atualização' });

    try {
      Object.assign(updates, calculateQuoteMoney(parsed.data.items ?? existing.items, parsed.data.taxes ?? existing.taxes));
    } catch (moneyError) {
      // Invalid input is the caller's fault; invalid legacy data with no new items/taxes is left untouched.
      if (parsed.data.items !== undefined || parsed.data.taxes !== undefined) {
        return res.status(400).json({ error: moneyError instanceof Error ? moneyError.message : 'Itens do orçamento inválidos.' });
      }
    }
    updates.updated_at = new Date().toISOString();
    const { data, error } = await supabase.from('quotes').update(updates).eq('id', quoteId).eq('user_id', tenantContext.tenantId).select();
    if (error) throw error;
    res.json(data?.[0]);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

app.delete("/api/quotes/:quoteId", authenticate, async (req, res) => {
  try {
    const { quoteId } = req.params;
    const tenantContext = requireTenantContext(req);
    const { data: existing } = await supabase.from('quotes').select('user_id').eq('id', quoteId).eq('user_id', tenantContext.tenantId).maybeSingle();
    if (!existing) return res.status(404).json({ error: 'Orçamento não encontrado' });
    const { error } = await supabase.from('quotes').delete().eq('id', quoteId).eq('user_id', tenantContext.tenantId);
    if (error) throw error;
    res.json({ success: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

app.get("/api/quote/next-number", authenticate, async (req, res) => {
  res.json({ quoteNumber: makeQuoteNumber() });
});

app.get("/api/quote/public/:id", (_req, res) => {
  res.status(410).json({ error: 'Link antigo desativado. Solicite um novo link seguro da proposta.' });
});

async function getActiveProposal(slug) {
  if (!supabase) return null;
  if (!/^[A-Za-z0-9]{8}$/.test(String(slug || ''))) return null;
  const { data } = await supabase.from('proposals')
    .select('id, quote_id, user_id, is_active, expires_at')
    .eq('slug', slug).maybeSingle();
  if (!data || !data.is_active || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return data;
}

async function validateQuoteStatusTransition(id, newStatus, allowedFrom) {
  if (!supabase) return "Supabase not configured";
  const { data } = await supabase.from('quotes').select('status').eq('id', id).single();
  if (!data) return "Orçamento não encontrado";
  if (!allowedFrom.includes(data.status)) return `Orçamento já está como "${data.status}". Não é possível alterar para "${newStatus}".`;
  return null;
}

const approveBodySchema = z.object({ clientName: z.string().trim().max(120).optional() }).passthrough();

// Resend reports most failures in the returned `error` instead of throwing: log both.
async function deliverEmail(resend: Resend, label: string, payload: Parameters<Resend['emails']['send']>[0]) {
  try {
    const { error } = await resend.emails.send(payload);
    if (error) console.error(`[ERRO] Resend ${label}:`, error.message || error);
  } catch (error) {
    console.error(`[ERRO] Resend ${label}:`, error);
  }
}

app.post("/api/proposal/:slug/approve", proposalSlugLimiter, async (req, res) => {
  if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
  try {
    const proposal = await getActiveProposal(req.params.slug);
    if (!proposal) return res.status(410).json({ error: 'Proposta inválida ou expirada.' });
    const id = proposal.quote_id;
    const parsedBody = approveBodySchema.safeParse(req.body || {});
    if (!parsedBody.success) return res.status(400).json({ error: 'Nome informado inválido.' });
    const { clientName } = parsedBody.data;
    const validationError = await validateQuoteStatusTransition(id, 'approved', ['sent', 'viewed', 'pending', 'draft']);
    if (validationError) return res.status(400).json({ error: validationError });

    // Buscar dados do quote + perfil para envio de email
    const { data: quote } = await supabase.from('quotes')
      .select('id, quote_number, client_name, client_email, total, profiles!inner(company_name, email)')
      .eq('id', id).single();

    const approvedAt = new Date().toISOString();
    const { data: transitioned, error } = await supabase.from('quotes').update({ status: 'approved', approved_at: approvedAt, updated_at: approvedAt }).eq('id', id).in('status', ['sent', 'viewed', 'pending', 'draft']).select('id');
    if (error) throw error;
    if (!transitioned?.length) return res.status(409).json({ error: 'A proposta já foi atualizada.' });
    await supabase.from('proposals').update({ approved_at: approvedAt }).eq('id', proposal.id);

    // Both notifications are awaited (serverless may freeze the function right after the
    // response) and every interpolated value is HTML-escaped. A delivery failure is logged
    // but never undoes the approval.
    const quoteProfile = Array.isArray(quote?.profiles) ? quote.profiles[0] : quote?.profiles;
    const resend = getResend();
    const from = process.env.RESEND_FROM || 'ORKTO <onboarding@resend.dev>';
    const deliveries: Array<Promise<void>> = [];
    if (resend && quote?.client_email) {
      const companyName = escapeHtml(quoteProfile?.company_name || 'o profissional');
      deliveries.push(deliverEmail(resend, 'cliente', {
        from,
        to: [quote.client_email],
        subject: `Proposta #${sanitizeSubject(String(quote.quote_number ?? ''))} aprovada com sucesso!`,
        html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#111;color:#fff;border-radius:16px">
          <h2 style="color:#25D366;margin:0 0 12px">Proposta Aprovada!</h2>
          <p style="color:#aaa;font-size:14px;margin:0 0 8px">Sua proposta <strong style="color:#fff">#${escapeHtml(quote.quote_number)}</strong> foi aprovada com sucesso.</p>
          <p style="color:#aaa;font-size:14px;margin:0 0 16px">Profissional: <strong style="color:#fff">${companyName}</strong></p>
          <div style="background:#1a1a1a;border-radius:12px;padding:16px;margin:0 0 16px">
            <p style="color:#888;font-size:12px;margin:0 0 4px">Valor total</p>
            <p style="color:#FF9F1C;font-size:24px;font-weight:bold;margin:0">R$ ${escapeHtml(Number(quote.total).toFixed(2).replace('.', ','))}</p>
          </div>
          <p style="color:#666;font-size:12px;margin:0">O profissional entrará em contato para prosseguir com o pagamento.</p>
          <p style="color:#555;font-size:11px;margin-top:20px">ORKTO — Sistema operacional de vendas</p>
        </div>`,
      }));
    }
    if (resend && quoteProfile?.email) {
      const who = clientName || quote?.client_name || 'cliente';
      deliveries.push(deliverEmail(resend, 'dono', {
        from,
        to: [quoteProfile.email],
        subject: `Orçamento aprovado por ${sanitizeSubject(String(who))}!`,
        html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#111;color:#fff;border-radius:16px">
          <h2 style="color:#FF9F1C;margin:0 0 8px">Orçamento Aprovado!</h2>
          <p style="color:#aaa;font-size:14px;margin:0 0 16px"><strong style="color:#fff">${escapeHtml(clientName || quote?.client_name || 'Cliente')}</strong> acabou de aprovar o orçamento <strong style="color:#fff">#${escapeHtml(quote?.quote_number)}</strong>.</p>
          <p style="color:#555;font-size:11px;margin-top:20px">ORKTO — Sistema operacional de vendas</p>
        </div>`,
      }));
    }
    await Promise.all(deliveries);

    res.json({ success: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

app.post("/api/proposal/:slug/reject", proposalSlugLimiter, async (req, res) => {
  if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
  try {
    const proposal = await getActiveProposal(req.params.slug);
    if (!proposal) return res.status(410).json({ error: 'Proposta inválida ou expirada.' });
    const id = proposal.quote_id;
    const validationError = await validateQuoteStatusTransition(id, 'rejected', ['sent', 'viewed', 'pending', 'draft']);
    if (validationError) return res.status(400).json({ error: validationError });
    const { data: transitioned, error } = await supabase.from('quotes').update({ status: 'rejected', rejected_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id).in('status', ['sent', 'viewed', 'pending', 'draft']).select('id');
    if (error) throw error;
    if (!transitioned?.length) return res.status(409).json({ error: 'A proposta já foi atualizada.' });
    await supabase.from('proposals').update({ is_active: false }).eq('id', proposal.id);
    res.json({ success: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

app.post("/api/auth/demo-login", async (req, res) => {
  // S-01: demo login only exists with ENABLE_DEMO_LOGIN=true, outside production,
  // and with a password provided by DEMO_LOGIN_PASSWORD (no credentials in code).
  const demo = resolveDemoLogin(process.env);
  if (!demo.enabled) {
    if (demo.reason === 'missing_password') {
      return res.status(503).json({ error: 'Modo demo não configurado.', code: 'demo_login_not_configured' });
    }
    return res.status(403).json({ error: 'Modo demo indisponível. Crie uma conta.', code: 'demo_login_disabled' });
  }
  if (!supabaseClient || !supabase) return res.status(503).json({ error: "Supabase not configured" });
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email: demo.email, password: demo.password });
    if (!error && data.session) {
      return res.json({ session: data.session });
    }
    // Create demo user with admin API (auto-confirms email, bypasses confirmation)
    const { error: createError } = await supabase.auth.admin.createUser({
      email: demo.email,
      password: demo.password,
      email_confirm: true,
      user_metadata: { full_name: 'Dono do Negócio' },
    });
    if (createError && !createError.message?.includes('already been registered')) {
      throw createError;
    }
    // Now sign in
    const { data: sessionData, error: sessionError } = await supabaseClient.auth.signInWithPassword({
      email: demo.email, password: demo.password,
    });
    if (sessionError) throw sessionError;
    res.json({ session: sessionData.session });
  } catch (error: any) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error?.message || error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

const waitlistSchema = z.object({
  email: z.string().email("Email inválido"),
  name: z.string().optional(), phone: z.string().optional(),
  source: z.string().default("landing_page"), referralCode: z.string().optional(),
});

app.post("/api/waitlist", async (req, res) => {
  if (!supabase) return res.status(500).json({ error: "Supabase não configurado" });
  const parsed = waitlistSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    const { email, name, phone, source, referralCode } = parsed.data;
    const { data: existing } = await supabase.from("waitlist").select("id, status").eq("email", email).single();
    if (existing) return res.json({ success: true, message: "Email já registrado na lista", alreadyRegistered: true });
    let referredBy = null;
    if (referralCode) {
      const { data: referrer } = await supabase.from("waitlist").select("id").eq("referral_code", referralCode).single();
      referredBy = referrer?.id || null;
    }
    const { data, error } = await supabase.from("waitlist").insert([{ email, name: name || null, phone: phone || null, source, referred_by: referredBy }]).select("id, referral_code").single();
    if (error) throw error;
    res.json({ success: true, referralCode: data.referral_code });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

app.get("/api/waitlist/count", async (_req, res) => {
  if (!supabase) return res.json({ count: 0 });
  try {
    const { count } = await supabase.from("waitlist").select("*", { count: "exact", head: true });
    res.json({ count: count || 0 });
  } catch { res.json({ count: 0 }); }
});

// ===== Asaas =====
const ASAAS_API_URL = process.env.ASAAS_ENVIRONMENT === 'production' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3';

class AsaasApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'asaas_error') {
    super(message);
    this.name = 'AsaasApiError';
    this.status = status;
    this.code = code;
  }
}

function getAsaasApiKey() {
  const key = process.env.ASAAS_API_KEY?.trim();
  if (!key) throw new AsaasApiError('Asaas API key not configured', 503, 'missing_api_key');

  const environment = process.env.ASAAS_ENVIRONMENT === 'production' ? 'production' : 'sandbox';
  const looksLikeProduction = key.includes('_prod_');
  const looksLikeSandbox = /_(hmlg|sandbox|homolog)/i.test(key);
  if ((environment === 'production' && looksLikeSandbox) || (environment === 'sandbox' && looksLikeProduction)) {
    throw new AsaasApiError('Asaas key does not match configured environment', 503, 'invalid_environment');
  }
  return key;
}

function sendAsaasError(res, error: unknown) {
  if (error instanceof AsaasApiError) {
    const configurationError = error.status === 401 || error.code === 'invalid_environment' || error.code === 'invalid_access_token' || error.code === 'missing_api_key';
    return res.status(configurationError ? 503 : error.status >= 400 && error.status < 500 ? 400 : 502).json({
      error: configurationError
        ? 'Pagamento temporariamente indisponível. A credencial segura do Asaas precisa ser atualizada.'
        : error.message,
      code: configurationError ? 'PAYMENT_PROVIDER_CONFIGURATION' : 'PAYMENT_PROVIDER_ERROR',
    });
  }
  return res.status(502).json({ error: 'Não foi possível conectar ao pagamento. Tente novamente.', code: 'PAYMENT_PROVIDER_UNAVAILABLE' });
}

function isMatchingWebhookToken(received: unknown, expected: string) {
  return safeEqualSecret(received, expected);
}

async function requestAsaas(method, path, body = null, apiKey) {
  const key = apiKey || getAsaasApiKey();
  let response;
  try {
    response = await fetch(`${ASAAS_API_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'access_token': key, 'User-Agent': 'orkto/1.0' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AsaasApiError('Falha de conexão com o Asaas.', 502, 'network_error');
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); }
    catch { throw new AsaasApiError('Resposta inválida do Asaas.', response.status || 502, 'invalid_response'); }
  }

  if (!response.ok) {
    const providerError = data?.errors?.[0];
    const code = String(providerError?.code || `http_${response.status}`);
    const description = String(providerError?.description || 'O Asaas recusou a solicitação.');
    console.error(`[ASAAS] ${method} ${path} status=${response.status} code=${code}`);
    throw new AsaasApiError(description, response.status, code);
  }
  return data;
}

function publicAppUrl(req) {
  const candidate = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid protocol');
    return url.origin;
  } catch {
    return 'https://orkto.vercel.app';
  }
}

app.post("/api/asaas/checkout", authenticate, async (req, res) => {
  try {
    const userId = requireTenantContext(req).tenantId;
    const { plan } = req.body;
    if (!['pro', 'business'].includes(plan)) return res.status(400).json({ error: "Plano inválido" });
    const apiKey = getAsaasApiKey();
    const prices = PLAN_PRICES;
    const names = { pro: 'ORKTO Pro', business: 'ORKTO Business' };
    const appUrl = publicAppUrl(req);
    const nextDueDate = `${new Date().toISOString().split('T')[0]} 12:00:00`;
    const checkout = await requestAsaas('POST', '/checkouts', {
      billingTypes: ['CREDIT_CARD'],
      chargeTypes: ['RECURRENT'],
      minutesToExpire: 60,
      externalReference: billingReference(userId, plan),
      callback: {
        successUrl: `${appUrl}/?checkout=success`,
        cancelUrl: `${appUrl}/?checkout=cancel`,
        expiredUrl: `${appUrl}/?checkout=expired`,
      },
      items: [{ name: names[plan], description: 'Assinatura mensal ORKTO', quantity: 1, value: prices[plan] }],
      subscription: { cycle: 'MONTHLY', nextDueDate },
    }, apiKey);
    if (!checkout?.id) throw new AsaasApiError('O Asaas não retornou o checkout.', 502, 'missing_checkout_id');
    const checkoutUrl = checkout.link || `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(checkout.id)}`;
    res.json({
      success: true,
      checkoutId: checkout.id,
      url: checkoutUrl,
      status: checkout.status || 'ACTIVE',
    });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    sendAsaasError(res, error);
  }
});

// Records a confirmed payment whose quote no longer exists (purged by the retention job) or is
// expired. Money was received, so it is kept as a payment_records row with quote_id = null plus a
// log line, and the webhook is acknowledged (200) instead of failing forever (B-01).
async function recordOrphanPayment(payment: any, reason: string, ownerId: string | null, confirmedAt: string) {
  let userId = ownerId;
  if (!userId) {
    const { data: existing, error: existingError } = await supabase.from('payment_records').select('user_id').eq('payment_id', payment.id).maybeSingle();
    if (existingError) throw existingError;
    userId = existing?.user_id || null;
  }
  console.warn(`[ASAAS][PAGAMENTO_ORFAO] payment=${payment.id} motivo=${reason} valor=${Number(payment.value || 0)} dono=${userId || 'desconhecido'}`);
  if (!userId) {
    // payment_records.user_id is NOT NULL: without an owner the payment goes to orphan_payments
    // (migration 202612090007) so the money stays traceable for manual reconciliation.
    console.error(`[ASAAS][PAGAMENTO_ORFAO] payment=${payment.id} sem dono identificável; requer conciliação manual.`);
    const { error: orphanError } = await supabase.from('orphan_payments').upsert({
      payment_id: payment.id, provider: 'asaas', amount: Number(payment.value || 0), reason,
      raw_reference: payment.externalReference ? String(payment.externalReference).slice(0, 200) : null,
    }, { onConflict: 'payment_id' });
    if (orphanError) throw orphanError;
    return;
  }
  const { error } = await supabase.from('payment_records').upsert({
    payment_id: payment.id, user_id: userId, quote_id: null,
    amount: Number(payment.value || 0), status: 'confirmed', confirmed_at: confirmedAt,
  }, { onConflict: 'payment_id' });
  if (error) throw error;
}

async function processAsaasEvent({ event, payment, checkout, subscription }: any) {
  const confirmedAt = new Date().toISOString();
  if (event === 'CHECKOUT_PAID' && checkout) {
    const { userId, plan } = parseBillingReference(checkout.externalReference);
    if (userId && ['pro', 'business'].includes(plan)) {
      const { data: profile, error: profileError } = await supabase.from('profiles').update({ active_plan: plan }).eq('id', userId).select('id').maybeSingle();
      if (profileError) throw profileError;
      if (!profile) throw new Error('Perfil da assinatura não encontrado.');
      const amount = Array.isArray(checkout.items)
        ? checkout.items.reduce((sum, item) => sum + Number(item?.value || 0) * Number(item?.quantity || 1), 0)
        : Number(checkout.value || 0);
      const { error: recordError } = await supabase.from('payment_records').upsert({
        payment_id: `checkout:${checkout.id}`, user_id: userId, quote_id: null,
        amount, status: 'confirmed', confirmed_at: confirmedAt,
      }, { onConflict: 'payment_id' });
      if (recordError) throw recordError;
    }
  }
  if ((event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') && payment) {
    const ref = payment.externalReference;
    if (ref && !payment.subscription) {
      if (!isUuid(ref)) {
        console.warn(`[ASAAS] payment=${payment.id} com externalReference que não é um orçamento; ignorado.`);
      } else {
        const { data: quote, error: quoteLookupError } = await supabase.from('quotes').select('id,user_id,total,retention_expires_at').eq('id', ref).maybeSingle();
        if (quoteLookupError) throw quoteLookupError;
        const expired = Boolean(quote?.retention_expires_at) && new Date(quote.retention_expires_at).getTime() <= Date.now();
        if (!quote || expired) {
          await recordOrphanPayment(payment, quote ? 'orcamento_expirado' : 'orcamento_inexistente', quote?.user_id || null, confirmedAt);
        } else {
          const { error: quoteError } = await supabase.from('quotes').update({ status: 'approved', approved_at: confirmedAt, updated_at: confirmedAt }).eq('id', quote.id);
          if (quoteError && /expirado/i.test(String(quoteError.message))) {
            // The retention trigger rejected the update: the quote expired between the lookup and now.
            await recordOrphanPayment(payment, 'orcamento_expirado', quote.user_id, confirmedAt);
          } else {
            if (quoteError) throw quoteError;
            const { error: recordError } = await supabase.from('payment_records').upsert({
              payment_id: payment.id, user_id: quote.user_id, quote_id: quote.id,
              amount: Number(payment.value || quote.total), status: 'confirmed', confirmed_at: confirmedAt,
            }, { onConflict: 'payment_id' });
            if (recordError) throw recordError;
          }
        }
      }
    }
    const parsedReference = parseBillingReference(ref);
    const userId = parsedReference.userId;
    if (userId && payment.subscription) {
      // B-02: the plan comes from the reference. Only legacy references (user id alone) fall back to
      // the Asaas subscription value; that lookup is NOT swallowed: a failure fails the event so Asaas retries.
      let plan: string = parsedReference.plan;
      if (!plan) {
        const sub = await requestAsaas('GET', `/subscriptions/${payment.subscription}`, null, process.env.ASAAS_API_KEY);
        plan = planFromSubscriptionValue(sub?.value) || '';
        if (!plan) console.warn(`[ASAAS] assinatura ${payment.subscription} com valor ${sub?.value} desconhecido; plano não alterado.`);
      }
      if (plan) {
        const { error: profileError } = await supabase.from('profiles').update({ active_plan: plan }).eq('id', userId);
        if (profileError) throw profileError;
      }
      const { error: recordError } = await supabase.from('payment_records').upsert({
        payment_id: payment.id, user_id: userId, quote_id: null,
        amount: Number(payment.value || 0), status: 'confirmed', confirmed_at: confirmedAt,
      }, { onConflict: 'payment_id' });
      if (recordError) throw recordError;
    }
  }
  if ((event === 'PAYMENT_OVERDUE' || event === 'PAYMENT_DELETED') && payment?.id) {
    const status = event === 'PAYMENT_OVERDUE' ? 'overdue' : 'deleted';
    const { error: recordError } = await supabase.from('payment_records').update({ status }).eq('payment_id', payment.id);
    if (recordError) throw recordError;
  }
  if (event === 'SUBSCRIPTION_CANCELED' && subscription) {
    const { userId } = parseBillingReference(subscription.externalReference);
    if (userId) {
      const { error: profileError } = await supabase.from('profiles').update({ active_plan: 'free' }).eq('id', userId);
      if (profileError) throw profileError;
    }
  }
}

app.post("/api/asaas/webhook", async (req, res) => {
  try {
    if (!supabase) return res.status(503).json({ error: 'Banco indisponível.' });
    const asaasSecret = process.env.ASAAS_WEBHOOK_SECRET;
    if (!asaasSecret) {
      return res.status(503).json({ error: 'Webhook não configurado com segredo de validação.' });
    }
    if (!isMatchingWebhookToken(req.headers['asaas-access-token'], asaasSecret)) {
      return res.status(401).json({ error: 'Token de webhook inválido.' });
    }
    const { event, payment, checkout, subscription } = req.body || {};
    if (!event || (!payment && !checkout && !subscription)) return res.status(400).json({ error: "Invalid webhook" });
    const eventId = String(req.body?.id || '');
    if (!eventId) return res.status(400).json({ error: 'Webhook sem identificador de evento.' });

    // B-05: claim the event with INSERT ... ON CONFLICT semantics (primary key) before doing any work.
    // Concurrent duplicates lose the race (23505) and are acknowledged without reprocessing.
    const { error: claimError } = await supabase.from('asaas_webhook_events').insert({ event_id: eventId, event_type: String(event) });
    if (claimError?.code === '23505') return res.json({ received: true, duplicate: true });
    if (claimError) throw claimError;

    try {
      await processAsaasEvent({ event, payment, checkout, subscription });
    } catch (processingError) {
      // Release the claim so Asaas' retry can process the event again.
      const { error: releaseError } = await supabase.from('asaas_webhook_events').delete().eq('event_id', eventId);
      if (releaseError) console.error(`[ASAAS] não foi possível liberar o evento ${eventId} após falha:`, releaseError.message);
      throw processingError;
    }
    res.json({ received: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

// ===== PIX para orçamentos =====
async function fetchPixData(paymentId: string, apiKey: string) {
  try {
    return await requestAsaas('GET', `/payments/${paymentId}/pixQrCode`, null, apiKey);
  } catch {
    const paymentDetails = await requestAsaas('GET', `/payments/${paymentId}`, null, apiKey);
    return paymentDetails?.pixQrCode ? { encodedImage: paymentDetails.pixQrCode.encodedImage, payload: paymentDetails.pixQrCode.payload } : null;
  }
}

app.post("/api/proposal/:slug/pix", pixSlugLimiter, async (req, res) => {
  try {
    if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
    const proposal = await getActiveProposal(req.params.slug);
    if (!proposal) return res.status(410).json({ error: 'Proposta inválida ou expirada.' });
    const id = proposal.quote_id;
    const { data: quote, error } = await supabase.from('quotes').select('id, total, status, user_id').eq('id', id).single();
    if (error || !quote) return res.status(404).json({ error: "Orçamento não encontrado" });
    if (quote.status !== 'approved' && quote.status !== 'pending') return res.status(400).json({ error: "Orçamento precisa estar aprovado para gerar PIX" });
    const apiKey = process.env.ASAAS_API_KEY;
    if (!apiKey) return res.status(503).json({ error: 'PIX indisponível: Asaas não configurado.' });

    // B-07: an already paid quote never gets a new charge, and a pending charge for the same
    // amount is reused instead of creating another QR code on every click/reload.
    const { data: paidRows, error: paidError } = await supabase.from('payment_records').select('payment_id').eq('quote_id', quote.id).in('status', ['confirmed', 'received', 'CONFIRMED', 'RECEIVED']).limit(1);
    if (paidError) throw paidError;
    if (paidRows?.length) return res.status(409).json({ error: 'Este orçamento já foi pago.', code: 'ALREADY_PAID' });

    const { data: pendingRows, error: pendingError } = await supabase.from('payment_records').select('payment_id, amount, status').eq('quote_id', quote.id).in('status', ['pending', 'PENDING']).order('created_at', { ascending: false }).limit(1);
    if (pendingError) throw pendingError;
    const pending = pendingRows?.[0];
    if (pending && Math.abs(Number(pending.amount) - Number(quote.total)) < 0.005) {
      try {
        const reusedPix = await fetchPixData(pending.payment_id, apiKey);
        if (reusedPix) {
          return res.json({
            success: true, paymentId: pending.payment_id, reused: true,
            pix: { qrCode: reusedPix.encodedImage || null, key: reusedPix.payload || null },
            value: Number(quote.total), status: pending.status,
          });
        }
      } catch (reuseError) {
        console.warn(`[ASAAS] cobrança pendente ${pending.payment_id} não pôde ser reutilizada; criando outra.`, reuseError instanceof Error ? reuseError.message : '');
      }
    }

    let customerId = process.env.ASAAS_GLOBAL_CUSTOMER_ID;
    if (!customerId) {
      try {
        const existingCustomers = await requestAsaas('GET', `/customers?name=Orkto+Platform&limit=1`, null, apiKey);
        customerId = existingCustomers?.data?.[0]?.id;
      } catch {}
      if (!customerId) {
        const newCustomer = await requestAsaas('POST', '/customers', { name: 'Orkto Platform', email: 'pix@orkto.co', cpfCnpj: '000.000.000-00', notificationDisabled: true }, apiKey);
        customerId = newCustomer?.id;
      }
    }
    const payment = await requestAsaas('POST', '/payments', {
      customer: customerId, billingType: 'PIX', value: Number(quote.total),
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      description: `Orçamento #${quote.id.substring(0, 8)}`, externalReference: quote.id,
    }, apiKey);
    if (!payment || !payment.id) return res.status(500).json({ error: "Falha ao gerar cobrança PIX" });
    const { error: recordError } = await supabase.from('payment_records').upsert({ payment_id: payment.id, user_id: quote.user_id, quote_id: quote.id, amount: Number(quote.total), status: payment.status || 'pending' }, { onConflict: 'payment_id' });
    if (recordError) throw recordError;
    const pixData = await fetchPixData(payment.id, apiKey);
    res.json({
      success: true, paymentId: payment.id,
      pix: pixData ? { qrCode: pixData.encodedImage || null, key: pixData.payload || null } : null,
      value: Number(quote.total), status: payment.status,
    });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
  }
});

// ===== Propostas (links compartilháveis) =====
const SLUG_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function generateSlug(): string {
  let slug = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) slug += SLUG_CHARS[bytes[i] % SLUG_CHARS.length];
  return slug;
}

app.post('/api/quotes/:quoteId/extend', authenticate, async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Banco indisponível' });
  if (!z.string().datetime({ offset: true }).safeParse(req.body.expectedExpiry).success) return res.status(400).json({ error: 'Atualize o orçamento antes de prorrogar.' });
  const { data, error } = await supabase.rpc('extend_quote_retention', { p_quote_id: req.params.quoteId, p_user_id: requireTenantContext(req).tenantId, p_expected_expiry: req.body.expectedExpiry });
  if (error) return res.status(400).json({ error: error.message });
  res.json({ expiresAt: data });
});

function proposalLinkBase(req: express.Request) {
  const requestOrigin = `${req.protocol}://${req.get('host')}`;
  return process.env.VERCEL_ENV === 'production' ? (process.env.APP_URL || requestOrigin) : requestOrigin;
}

async function createUniqueSlug(): Promise<string> {
  let slug = generateSlug();
  for (let attempts = 0; attempts < 10; attempts += 1) {
    const { data: existing } = await supabase.from('proposals').select('id').eq('slug', slug).maybeSingle();
    if (!existing) break;
    slug = generateSlug();
  }
  return slug;
}

// P-01: the proposal that is already active (and not expired) is reused, so a resend never
// invalidates the link the client already holds.
async function findActiveProposal(quoteId: string, userId: string) {
  const { data, error } = await supabase.from('proposals')
    .select('id, slug, expires_at')
    .eq('quote_id', quoteId).eq('user_id', userId).eq('is_active', true)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

// P-01: sending only moves draft/pending quotes to "sent"; approved/rejected/viewed/... never regress.
async function markQuoteSent(quoteId: string, userId: string) {
  const now = new Date().toISOString();
  const { error } = await supabase.from('quotes')
    .update({ status: 'sent', sent_at: now, updated_at: now })
    .eq('id', quoteId).eq('user_id', userId).in('status', ['draft', 'pending']);
  if (error) throw error;
}

app.post("/api/proposal/generate", authenticate, async (req, res) => {
  try {
    const tenantContext = requireTenantContext(req);
    const userId = tenantContext.tenantId;
    const { quoteId } = req.body || {};
    if (!quoteId) return res.status(400).json({ error: "quoteId required" });
    if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
    if (!isUuid(quoteId)) return res.status(404).json({ error: "Orçamento não encontrado" });

    const { data: quote, error: qErr } = await supabase.from('quotes').select('id, user_id, retention_expires_at').eq('id', quoteId).eq('user_id', tenantContext.tenantId).maybeSingle();
    if (qErr || !quote) return res.status(404).json({ error: "Orçamento não encontrado" });
    if (quote.retention_expires_at && new Date(quote.retention_expires_at).getTime() <= Date.now()) {
      return res.status(410).json({ error: 'Orçamento expirado e indisponível.' });
    }

    let proposal = await findActiveProposal(quoteId, userId);
    if (!proposal) {
      const slug = await createUniqueSlug();
      const { data: created, error: pErr } = await supabase.from('proposals').insert([{
        slug, quote_id: quoteId, user_id: userId,
        expires_at: new Date(Date.now() + 14 * 86400000).toISOString(),
        is_active: true,
      }]).select().single();
      if (pErr) throw pErr;
      proposal = created;
    }

    await markQuoteSent(quoteId, userId);

    const link = `${proposalLinkBase(req)}/p/${proposal.slug}`;
    res.json({ success: true, slug: proposal.slug, link, expiresAt: proposal.expires_at, proposalId: proposal.id });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao gerar proposta. Tente novamente.' });
  }
});

const sendQuoteEmailSchema = z.object({
  quoteId: z.string().uuid(),
  to: z.string().trim().email().max(320),
  subject: z.string().trim().min(1).max(180),
  message: z.string().trim().min(1).max(5000),
});

// S-02: best-effort daily cap per user for outgoing proposal e-mails (in-memory;
// see the limitation documented in lib/daily-quota.ts).
const quoteEmailQuota = createDailyQuota(() => {
  const configured = Number.parseInt(process.env.QUOTE_EMAIL_DAILY_LIMIT || '', 10);
  return Number.isFinite(configured) && configured > 0 ? configured : 20;
});

const sanitizeSubject = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 180);

app.post("/api/quotes/:quoteId/email", authenticate, async (req, res) => {
  const resend = getResend();
  if (!resend) {
    return res.status(503).json({ error: 'Envio de e-mail ainda não configurado.', code: 'email_not_configured' });
  }
  if (!supabase) return res.status(500).json({ error: 'Supabase não configurado.' });

  const parsed = sendQuoteEmailSchema.safeParse({ ...req.body, quoteId: req.params.quoteId });
  if (!parsed.success) return res.status(400).json({ error: 'Revise o destinatário, assunto e mensagem.' });

  const tenantContext = requireTenantContext(req);
  let quotaKey: string | null = null;
  try {
    const { quoteId, to, message } = parsed.data;
    const subject = sanitizeSubject(parsed.data.subject);
    const { data: quote, error: quoteError } = await supabase.from('quotes')
      .select('id, retention_expires_at, quote_number, client_name, client_email, client_vehicle_or_service, items, subtotal, discount_total, total, profiles!inner(company_name, company_logo, email, quote_color)')
      .eq('id', quoteId)
      .eq('user_id', tenantContext.tenantId)
      .maybeSingle();
    if (quoteError || !quote) return res.status(404).json({ error: 'Orçamento não encontrado.' });

    // The recipient is bound to the e-mail registered on the quote so the route cannot be
    // used as a generic relay. A quote without an e-mail binds it on its first successful send.
    const registeredEmail = String(quote.client_email || '').trim().toLowerCase();
    if (registeredEmail && registeredEmail !== to.toLowerCase()) {
      return res.status(403).json({ error: 'O destinatário deve ser o e-mail do cliente cadastrado neste orçamento.', code: 'recipient_not_allowed' });
    }

    if (quote.retention_expires_at && new Date(quote.retention_expires_at).getTime() <= Date.now()) {
      return res.status(410).json({ error: 'Orçamento expirado e indisponível.' });
    }

    const quota = quoteEmailQuota.tryConsume(tenantContext.tenantId);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Limite diário de ${quota.limit} e-mails de propostas atingido. Tente novamente amanhã.`, code: 'daily_email_limit' });
    }
    quotaKey = tenantContext.tenantId;

    // P-01: reuse the active link; a brand-new slug is only persisted AFTER the e-mail was
    // accepted, so a Resend failure never invalidates the link the client already has.
    const activeProposal = await findActiveProposal(quoteId, tenantContext.tenantId);
    const slug = activeProposal?.slug ?? await createUniqueSlug();
    const expiresAt = activeProposal?.expires_at ?? (quote.retention_expires_at || new Date(Date.now() + 14 * 86400000).toISOString());
    const proposalLink = `${proposalLinkBase(req)}/p/${slug}`;
    const profile = Array.isArray(quote.profiles) ? quote.profiles[0] : quote.profiles;
    const color = /^#[0-9A-Fa-f]{6}$/.test(profile?.quote_color || '') ? profile.quote_color : '#FF9F1C';
    const items = Array.isArray(quote.items) ? quote.items : [];
    const itemRows = items.map(item => {
      const quantity = Number(item?.quantity || 0);
      const unitPrice = Number(item?.unitPrice || 0);
      const discount = Number(item?.discount || 0);
      const itemTotal = quantity * unitPrice * (1 - discount / 100);
      return `<tr><td style="padding:10px 6px;border-bottom:1px solid #eee"><strong>${escapeHtml(item?.name)}</strong></td><td style="padding:10px 6px;border-bottom:1px solid #eee;text-align:center">${escapeHtml(quantity)}</td><td style="padding:10px 6px;border-bottom:1px solid #eee;text-align:right">${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(itemTotal)}</td></tr>`;
    }).join('');

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM || 'ORKTO <onboarding@resend.dev>',
      to: [to],
      replyTo: profile?.email || undefined,
      subject,
      html: `<div style="font-family:Arial,sans-serif;background:#f5f5f5;padding:28px 12px;color:#18181b"><div style="max-width:600px;margin:auto;background:#fff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden"><div style="height:6px;background:${color}"></div><div style="padding:28px"><h1 style="font-size:20px;margin:0 0 6px">${escapeHtml(profile?.company_name || 'ORKTO')}</h1><p style="color:#71717a;margin:0 0 24px">Proposta #${escapeHtml(quote.quote_number)}</p><div style="white-space:pre-line;line-height:1.6;background:#fafafa;border-left:3px solid ${color};padding:16px;margin-bottom:24px">${escapeHtml(message)}</div><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr><th style="text-align:left;padding:8px 6px">Item</th><th style="text-align:center;padding:8px 6px">Qtd.</th><th style="text-align:right;padding:8px 6px">Total</th></tr></thead><tbody>${itemRows}</tbody></table><p style="font-size:20px;font-weight:bold;text-align:right;margin:22px 0">Total: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(quote.total))}</p><p style="text-align:center;margin:28px 0"><a href="${escapeHtml(proposalLink)}" style="display:inline-block;background:#10b981;color:white;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:bold">Visualizar e aprovar proposta</a></p><p style="font-size:11px;color:#a1a1aa;text-align:center">Enviado com segurança pela ORKTO.</p></div></div></div>`,
    });
    if (error) throw new Error(error.message);
    quotaKey = null; // the e-mail was accepted: the quota stays consumed

    try {
      if (!activeProposal) {
        const { error: proposalError } = await supabase.from('proposals').insert([{
          slug, quote_id: quoteId, user_id: tenantContext.tenantId, expires_at: expiresAt, is_active: true,
        }]);
        if (proposalError) throw proposalError;
      }
      await markQuoteSent(quoteId, tenantContext.tenantId);
      if (!registeredEmail) {
        const { error: bindError } = await supabase.from('quotes').update({ client_email: to }).eq('id', quoteId).eq('user_id', tenantContext.tenantId);
        if (bindError) console.error('[ERRO] Não foi possível registrar o e-mail do cliente no orçamento:', bindError.message);
      }
    } catch (postSendError) {
      console.error(`[ERRO] ${req.method} ${req.path} (após o envio):`, postSendError);
      return res.status(500).json({ error: 'O e-mail foi enviado, mas o link da proposta não pôde ser registrado. Gere um novo link e reenvie.', code: 'proposal_link_not_saved' });
    }
    res.json({ success: true, id: data?.id, proposalLink, expiresAt });
  } catch (error) {
    if (quotaKey) quoteEmailQuota.release(quotaKey);
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(502).json({ error: 'Não foi possível enviar o e-mail agora.' });
  }
});

// P-04: unknown, malformed, inactive and expired slugs all get the exact same response so the
// endpoint cannot be used to probe which links exist.
const PROPOSAL_UNAVAILABLE = { error: 'Proposta expirada', expired: true };
const isProposalAvailable = (proposal: { is_active?: boolean; expires_at?: string } | null) =>
  Boolean(proposal && proposal.is_active && new Date(String(proposal.expires_at)).getTime() > Date.now());

app.get("/api/proposal/:slug", proposalSlugLimiter, async (req, res) => {
  try {
    const { slug } = req.params;
    if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
    if (!/^[A-Za-z0-9]{8}$/.test(String(slug || ''))) return res.status(410).json(PROPOSAL_UNAVAILABLE);

    const { data: proposal, error: pErr } = await supabase.from('proposals')
      .select('id, slug, quote_id, is_active, expires_at, viewed_at, approved_at, created_at')
      .eq('slug', slug).maybeSingle();

    if (pErr) throw pErr;
    if (!isProposalAvailable(proposal)) return res.status(410).json(PROPOSAL_UNAVAILABLE);

    // Buscar dados do orçamento + perfil do profissional
    const { data: quote, error: qErr } = await supabase.from('quotes')
      .select('id, quote_number, client_name, client_phone, client_email, client_vehicle_or_service, notes, items, subtotal, discount_total, taxes, total, valid_value_days, payment_instructions, status, profiles!inner(company_name, company_logo, address, whatsapp_number, quote_color, brand_name)')
      .eq('id', proposal.quote_id).single();

    if (qErr || !quote) return res.status(410).json(PROPOSAL_UNAVAILABLE);

    // The link holder is not necessarily the client: contact data is masked in the public payload.
    res.json({ proposal, quote: { ...quote, client_phone: maskPhone(quote.client_phone), client_email: maskEmail(quote.client_email) } });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao buscar proposta.' });
  }
});

app.post("/api/proposal/:slug/viewed", proposalSlugLimiter, async (req, res) => {
  try {
    const { slug } = req.params;
    if (!supabase) return res.status(500).json({ error: "Supabase not configured" });
    if (!/^[A-Za-z0-9]{8}$/.test(String(slug || ''))) return res.status(410).json(PROPOSAL_UNAVAILABLE);

    const { data: proposal } = await supabase.from('proposals').select('id, quote_id, viewed_at, is_active, expires_at').eq('slug', slug).maybeSingle();
    if (!isProposalAvailable(proposal)) return res.status(410).json(PROPOSAL_UNAVAILABLE);

    if (!proposal.viewed_at) {
      const viewedAt = new Date().toISOString();
      await supabase.from('proposals').update({ viewed_at: viewedAt }).eq('id', proposal.id);
      await supabase.from('quotes').update({ status: 'viewed', viewed_at: viewedAt, updated_at: viewedAt })
        .eq('id', proposal.quote_id).eq('status', 'sent');
    }

    res.json({ success: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro interno.' });
  }
});

app.post("/api/proposal/:slug/refresh", authenticate, async (req, res) => {
  try {
    const userId = requireTenantContext(req).tenantId;
    const { slug } = req.params;
    if (!supabase) return res.status(500).json({ error: "Supabase not configured" });

    const { data: proposal } = await supabase.from('proposals')
      .select('id, user_id, quote_id').eq('slug', slug).eq('user_id', userId).maybeSingle();
    if (!proposal) return res.status(404).json({ error: "Proposta não encontrada" });

    // Invalidar antiga
    await supabase.from('proposals').update({ is_active: false }).eq('id', proposal.id).eq('user_id', userId);

    // Gerar novo slug
    let newSlug = generateSlug();
    let attempts = 0;
    while (attempts < 10) {
      const { data: existing } = await supabase.from('proposals').select('id').eq('slug', newSlug).maybeSingle();
      if (!existing) break;
      newSlug = generateSlug();
      attempts++;
    }

    const { data: newProposal, error: pErr } = await supabase.from('proposals').insert([{
      slug: newSlug, quote_id: proposal.quote_id, user_id: userId,
      expires_at: new Date(Date.now() + 14 * 86400000).toISOString(),
      is_active: true,
    }]).select().single();

    if (pErr) throw pErr;

    const baseUrl = process.env.APP_URL || 'http://localhost:5173';
    res.json({ success: true, slug: newSlug, link: `${baseUrl}/p/${newSlug}`, expiresAt: newProposal.expires_at });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao regenerar proposta.' });
  }
});

// ============================================================
// ORKTO Swarm - Onda 0/1: Conversations, Inbox, Approval Tasks
// ============================================================

// In-memory stores (fallback when Supabase not configured)
const conversationsMem: Array<{
  id: string;
  user_id: string;
  contact_name: string;
  contact_phone: string;
  status: string;
  source_channel: string;
  mood_state: string;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}> = [];

const messagesMem: Array<{
  id: string;
  conversation_id: string;
  sender_role: string;
  content: string;
  message_type: string;
  sent_at: string;
  direction: string;
  read_at?: string;
}> = [];

const approvalTasksMem: Array<{
  id: string;
  conversation_id: string;
  task_type: string;
  bot_name: string;
  proposed_content: string;
  reason: string;
  policy_applied: string;
  status: string;
  created_at: string;
  decided_at?: string;
  decided_by?: string;
}> = [];

// Helper: suggest response (mock HermesAdapter)
function suggestResponse(content: string): string {
  const lower = content.toLowerCase();
  if (lower.includes('preco') || lower.includes('valor') || lower.includes('quanto')) {
    return 'Olá! 👋 Analiso sua proposta e retorno com um valor personalizado em minutos. Me informe qual serviço você precisa.';
  }
  if (lower.includes('agenda') || lower.includes('horario') || lower.includes('marcar')) {
    return 'Combino com você! 📅 Tenho disponibilidade na próxima semana. Qual dia e horário funcionam melhor?';
  }
  if (lower.includes('obra') || lower.includes('servico') || lower.includes('orcamento')) {
    return 'Recebi sua solicitação! 🔧 Vou analisar os detalhes e preparo um orçamento personalizado. Pode me enviar mais informações?';
  }
  if (lower.includes('oi') || lower.includes('ola') || lower.includes('hello')) {
    return 'Olá! Bem-vindo ao atendimento. 👋 Como posso ajudar você hoje?';
  }
  return 'Recebi sua mensagem! 👍 Vou analisar e retorno o mais rápido possível.';
}

// C-10: the in-memory stores above exist for local development only. In a production-like runtime a
// missing database is a 503 (never a 200 that silently keeps data in a process that will not survive).
function conversationStoreAvailable(res: express.Response): boolean {
  if (supabase || !isProductionLike(process.env)) return true;
  res.status(503).json({ error: 'Serviço de dados indisponível. Tente novamente em instantes.', code: 'service_unavailable' });
  return false;
}

// C-09: every state transition of the conversational cycle leaves a row in orkto_audit_log.
// The result is checked: a failed audit write is logged loudly (and reported to Sentry) but does
// not undo a transition that already happened.
async function writeAudit(row: {
  user_id: string; conversation_id?: string | null; approval_task_id?: string | null; event_type: string;
  actor_type: 'human' | 'bot' | 'system'; actor_id?: string | null; trace_id?: string | null; event_data?: Record<string, unknown>;
}): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('orkto_audit_log').insert({ event_data: {}, ...row });
    if (!error) return true;
    console.error(`[AUDIT] falha ao gravar ${row.event_type}:`, error.message);
    Sentry.captureException(new Error(`audit write failed: ${row.event_type}: ${error.message}`));
  } catch (error) {
    console.error(`[AUDIT] falha ao gravar ${row.event_type}:`, error);
    Sentry.captureException(error);
  }
  return false;
}

const decisionBodySchema = z.object({ reason: z.string().trim().max(500).optional() }).passthrough();
const sendMessageSchema = z.object({ content: z.string().trim().min(1).max(4000) });

// GET /api/conversations
app.get("/api/conversations", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const userId = requireTenantContext(req).tenantId;
    let conversations: any[] = [];

    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_conversations')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      conversations = data || [];
    } else {
      conversations = conversationsMem
        .filter(c => c.user_id === userId)
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    }

    const enriched = await Promise.all(conversations.map(async (conv) => {
      let messages: any[] = [];
      if (supabase) {
        const { data, error } = await supabase
          .from('orkto_messages')
          .select('*')
          .eq('conversation_id', conv.id)
          .order('sent_at', { ascending: true });
        if (error) throw error;
        messages = data || [];
      } else {
        messages = messagesMem
          .filter(m => m.conversation_id === conv.id)
          .sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime());
      }

      const lastMessage = messages[messages.length - 1];
      const unreadCount = messages.filter(m => m.direction === 'incoming' && !m.read_at).length;

      return {
        id: conv.id,
        contact_name: conv.contact_name,
        contact_phone: conv.contact_phone,
        status: conv.status,
        source_channel: conv.source_channel,
        mood_state: conv.mood_state,
        last_message: lastMessage?.content?.slice(0, 100) || '',
        last_message_at: lastMessage?.sent_at || conv.created_at,
        unread_count: unreadCount,
        message_count: messages.length,
        created_at: conv.created_at,
        updated_at: conv.updated_at,
      };
    }));

    res.json(enriched);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao carregar conversas.' });
  }
});

// GET /api/conversations/:id
app.get("/api/conversations/:conversationId", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const userId = requireTenantContext(req).tenantId;
    const { conversationId } = req.params;
    if (!isUuid(conversationId)) return res.status(404).json({ error: 'Conversa não encontrada' });

    let conversation: any = null;
    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_conversations')
        .select('*')
        .eq('id', conversationId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      conversation = data;
    } else {
      conversation = conversationsMem.find(c => c.id === conversationId && c.user_id === userId);
    }

    if (!conversation) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    let messages: any[] = [];
    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('sent_at', { ascending: true });
      if (error) throw error;
      messages = data || [];
    } else {
      messages = messagesMem
        .filter(m => m.conversation_id === conversationId)
        .sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime());
    }

    let approvalTasks: any[] = [];
    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_approval_tasks')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      approvalTasks = data || [];
    } else {
      approvalTasks = approvalTasksMem.filter(t => t.conversation_id === conversationId);
    }

    res.json({ ...conversation, messages, approval_tasks: approvalTasks });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao carregar conversa.' });
  }
});

// GET /api/approval-tasks
app.get("/api/approval-tasks", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const userId = requireTenantContext(req).tenantId;
    let tasks: any[] = [];

    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_approval_tasks')
        .select('*, orkto_conversations!inner(id, user_id)')
        .eq('status', 'pending')
        .eq('orkto_conversations.user_id', userId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      tasks = data || [];
    } else {
      tasks = approvalTasksMem
        .filter(t => t.status === 'pending' && conversationsMem.some(c => c.id === t.conversation_id && c.user_id === userId))
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    }

    res.json(tasks);
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao carregar tarefas de aprovação.' });
  }
});

// C-03: strict body schema for the WhatsApp webhook. The phone must be a string (a JSON number is
// rejected), and the provider's event id (event_id | id | message_id) is used for deduplication.
const webhookBodySchema = z.object({
  sender_number: z.string().max(40).optional(),
  from: z.string().max(40).optional(),
  content: z.string().optional(),
  text: z.string().optional(),
  message: z.string().optional(),
  contact_name: z.string().nullish(),
  event_id: z.union([z.string(), z.number()]).optional(),
  id: z.union([z.string(), z.number()]).optional(),
  message_id: z.union([z.string(), z.number()]).optional(),
}).passthrough();

// POST /api/whatsapp/webhook - Simulated WhatsApp webhook
app.post("/api/whatsapp/webhook", async (req, res) => {
  try {
    const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Webhook real desabilitado. Configure WHATSAPP_WEBHOOK_SECRET.' });
    }
    if (!safeEqualSecret(req.header('x-orkto-webhook-secret'), webhookSecret)) {
      return res.status(401).json({ error: 'Assinatura do webhook inválida.' });
    }

    const tenantContext = resolveWebhookTenantContext(process.env);
    if (!tenantContext) {
      return res.status(503).json({ error: 'Webhook sem tenant configurado. Defina WHATSAPP_TENANT_ID.' });
    }
    if (!conversationStoreAvailable(res)) return;

    const parsedBody = webhookBodySchema.safeParse(req.body);
    if (!parsedBody.success) return res.status(400).json({ error: 'Corpo do webhook inválido.' });
    const body = parsedBody.data;
    const userId = tenantContext.tenantId;

    const senderNumber = normalizePhone(body.sender_number?.trim() || body.from?.trim() || '');
    if (!senderNumber) {
      return res.status(400).json({ error: "Número de remetente inválido" });
    }
    const content = [body.content, body.text, body.message].find(value => typeof value === 'string' && value.trim())?.trim() || '';
    if (!content || content.length > 4000) {
      return res.status(400).json({ error: 'Conteúdo da mensagem inválido (1 a 4000 caracteres).' });
    }
    // C-12: never cut characters off the number; prefer the provider's name, else the full number.
    const contactName = (typeof body.contact_name === 'string' ? body.contact_name.trim().slice(0, 120) : '') || senderNumber;
    const rawEventId = body.event_id ?? body.id ?? body.message_id;
    const externalEventId = rawEventId === undefined || rawEventId === null ? '' : String(rawEventId).trim().slice(0, 200);

    // Find or create conversation
    let conversation: any = null;
    if (supabase) {
      const findConversation = async () => {
        const { data, error } = await supabase
          .from('orkto_conversations')
          .select('*')
          .eq('user_id', userId)
          .in('contact_phone', phoneLookupVariants(senderNumber))
          .order('created_at', { ascending: true })
          .limit(1);
        if (error) throw error;
        return data?.[0] || null;
      };
      conversation = await findConversation();

      if (!conversation) {
        const { data: newConv, error: newErr } = await supabase
          .from('orkto_conversations')
          .insert({
            user_id: userId,
            contact_name: contactName,
            contact_phone: senderNumber,
            status: 'active',
            source_channel: 'whatsapp',
            mood_state: 'neutral',
          })
          .select()
          .single();
        if (newErr?.code === '23505') {
          conversation = await findConversation(); // lost a creation race: use the winner's row
        } else {
          if (newErr) throw newErr;
          conversation = newConv;
        }
        if (!conversation) throw new Error('Conversa não pôde ser criada.');
      }
    } else {
      conversation = conversationsMem.find(c => phoneLookupVariants(senderNumber).includes(c.contact_phone) && (!userId || c.user_id === userId));
      if (!conversation) {
        conversation = {
          id: crypto.randomUUID(),
          user_id: userId,
          contact_name: contactName,
          contact_phone: senderNumber,
          status: 'active',
          source_channel: 'whatsapp',
          mood_state: 'neutral',
          last_message_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        conversationsMem.push(conversation);
      } else {
        conversation.updated_at = new Date().toISOString();
        conversation.last_message_at = new Date().toISOString();
      }
    }

    // Create incoming message
    const messageId = crypto.randomUUID();
    const receivedAt = new Date().toISOString();
    const message: any = {
      id: messageId,
      conversation_id: conversation.id,
      sender_role: 'contact',
      content: content,
      message_type: 'text',
      sent_at: receivedAt,
      direction: 'incoming',
      ...(externalEventId ? { external_event_id: externalEventId } : {}),
    };

    if (supabase) {
      const { error: messageError } = await supabase.from('orkto_messages').insert(message);
      if (messageError?.code === '23505') {
        // Same provider event delivered again: acknowledge without creating another message or task.
        return res.json({ received: true, duplicate: true, conversation_id: conversation.id });
      }
      if (messageError) throw messageError; // 5xx: the provider retries and no task is created
    } else {
      if (externalEventId && messagesMem.some(m => (m as any).external_event_id === externalEventId)) {
        return res.json({ received: true, duplicate: true, conversation_id: conversation.id });
      }
      messagesMem.push(message);
    }

    // Create approval task via mock HermesAdapter
    const botName = 'Hunter';
    const suggestedResponse = suggestResponse(content);

    const task: any = {
      id: crypto.randomUUID(),
      conversation_id: conversation.id,
      task_type: 'response_suggestion',
      bot_name: botName,
      proposed_content: suggestedResponse,
      reason: 'Primeiro contato - qualificação inicial',
      policy_applied: 'observacao',
      status: 'pending',
      created_at: new Date().toISOString(),
    };

    if (supabase) {
      const { error: taskError } = await supabase.from('orkto_approval_tasks').insert(task);
      if (taskError) {
        // Roll the message back so the provider's retry is processed instead of being treated as a duplicate.
        const { error: rollbackError } = await supabase.from('orkto_messages').delete().eq('id', messageId);
        if (rollbackError) console.error('[ERRO] webhook: não foi possível desfazer a mensagem após falha da tarefa:', rollbackError.message);
        throw taskError;
      }

      // C-04: the conversation moves to the top of the list / unread count changes.
      const { error: touchError } = await supabase.from('orkto_conversations')
        .update({ last_message_at: receivedAt, updated_at: receivedAt })
        .eq('id', conversation.id).eq('user_id', userId);
      if (touchError) console.error('[ERRO] webhook: não foi possível atualizar a conversa:', touchError.message);

      await writeAudit({
        user_id: userId, conversation_id: conversation.id, event_type: 'message.received', actor_type: 'system',
        actor_id: 'whatsapp_webhook', event_data: { message_id: messageId, external_event_id: externalEventId || null },
      });
      await writeAudit({
        user_id: userId, conversation_id: conversation.id, approval_task_id: task.id, event_type: 'approval.requested',
        actor_type: 'bot', actor_id: botName.toLowerCase(), event_data: { task_type: task.task_type, policy_applied: task.policy_applied },
      });
    } else {
      approvalTasksMem.push(task);
    }

    console.log(`[ORKTO Swarm] Mensagem: ${conversation.id} -> tarefa: ${task.id}`);

    res.json({
      received: true,
      message_id: messageId,
      conversation_id: conversation.id,
      approval_task_id: task.id,
      suggested_response: suggestedResponse,
    });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao processar webhook.' });
  }
});

// POST /api/approval-tasks/:id/approve
app.post("/api/approval-tasks/:taskId/approve", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const tenantContext = requireTenantContext(req);
    const userId = tenantContext.tenantId;
    const { taskId } = req.params;
    if (!isUuid(taskId)) return res.status(404).json({ error: 'Tarefa ou conversa não encontrada' });
    const parsedBody = decisionBodySchema.safeParse(req.body || {});
    if (!parsedBody.success) return res.status(400).json({ error: 'Motivo inválido.' });
    const { reason } = parsedBody.data;

    let task: any = null;
    let conversation: any = null;

    if (supabase) {
      const { data: tData, error: tErr } = await supabase
        .from('orkto_approval_tasks')
        .select('*, orkto_conversations!inner(*)')
        .eq('id', taskId)
        .eq('orkto_conversations.user_id', userId)
        .maybeSingle();
      if (tErr) throw tErr;
      task = tData;
      conversation = tData?.orkto_conversations;

      if (!task || !conversation || conversation.user_id !== userId) {
        return res.status(404).json({ error: 'Tarefa ou conversa não encontrada' });
      }
      if (task.status !== 'pending') {
        return res.status(409).json({ error: 'Esta tarefa já foi decidida.', code: 'already_decided' });
      }

      // C-02: atomic compare-and-set. Only one concurrent decision can move the task out of
      // "pending"; the loser gets 0 rows back and a 409, and no message is created for it.
      const decidedAt = new Date().toISOString();
      const { data: updatedRows, error: updateError } = await supabase.from('orkto_approval_tasks').update({
        status: 'approved',
        decided_at: decidedAt,
        decided_by: tenantContext.userId,
        decision_reason: reason || '',
        updated_at: decidedAt,
      }).eq('id', taskId).eq('conversation_id', conversation.id).eq('status', 'pending').select();
      if (updateError) throw updateError;
      if (!updatedRows?.length) {
        return res.status(409).json({ error: 'Esta tarefa já foi decidida.', code: 'already_decided' });
      }

      const { error: messageError } = await supabase.from('orkto_messages').insert({
        conversation_id: task.conversation_id,
        sender_role: 'operator',
        content: task.proposed_content,
        message_type: 'text',
        sent_at: decidedAt,
        direction: 'outgoing',
      });
      if (messageError) {
        // Nothing was recorded for the contact: put the task back so the operator can try again.
        const { error: revertError } = await supabase.from('orkto_approval_tasks').update({
          status: 'pending', decided_at: null, decided_by: null, decision_reason: null, updated_at: new Date().toISOString(),
        }).eq('id', taskId).eq('conversation_id', conversation.id).eq('status', 'approved');
        if (revertError) console.error(`[ERRO] approve: não foi possível reverter a tarefa ${taskId}:`, revertError.message);
        throw messageError;
      }

      const { error: conversationError } = await supabase.from('orkto_conversations').update({
        updated_at: decidedAt,
        last_message_at: decidedAt,
      }).eq('id', task.conversation_id).eq('user_id', userId);
      if (conversationError) console.error('[ERRO] approve: não foi possível atualizar a conversa:', conversationError.message);

      await writeAudit({
        user_id: userId, conversation_id: task.conversation_id, approval_task_id: taskId, event_type: 'approval.approved',
        actor_type: 'human', actor_id: tenantContext.userId, event_data: { reason: reason || '', task_type: task.task_type },
      });
      task = { ...task, ...updatedRows[0] };
    } else {
      const idx = approvalTasksMem.findIndex(t => t.id === taskId && t.status === 'pending');
      if (idx === -1) return res.status(404).json({ error: 'Tarefa não encontrada' });

      task = approvalTasksMem[idx];
      conversation = conversationsMem.find(c => c.id === task.conversation_id);

      if (!conversation || conversation.user_id !== userId) {
        return res.status(404).json({ error: 'Conversa não encontrada' });
      }

      approvalTasksMem[idx] = {
        ...task,
        status: 'approved',
        decided_at: new Date().toISOString(),
        decided_by: userId,
        decision_reason: reason || '',
      };

      messagesMem.push({
        id: crypto.randomUUID(),
        conversation_id: task.conversation_id,
        sender_role: 'operator',
        content: task.proposed_content,
        message_type: 'text',
        sent_at: new Date().toISOString(),
        direction: 'outgoing',
      });

      conversation.updated_at = new Date().toISOString();
      conversation.last_message_at = new Date().toISOString();
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao aprovar tarefa.' });
  }
});

// POST /api/approval-tasks/:id/reject
app.post("/api/approval-tasks/:taskId/reject", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const tenantContext = requireTenantContext(req);
    const userId = tenantContext.tenantId;
    const { taskId } = req.params;
    if (!isUuid(taskId)) return res.status(404).json({ error: 'Tarefa ou conversa não encontrada' });
    const parsedBody = decisionBodySchema.safeParse(req.body || {});
    if (!parsedBody.success) return res.status(400).json({ error: 'Motivo inválido.' });
    const { reason } = parsedBody.data;

    let task: any = null;
    let conversation: any = null;

    if (supabase) {
      const { data: tData, error: tErr } = await supabase
        .from('orkto_approval_tasks')
        .select('*, orkto_conversations!inner(*)')
        .eq('id', taskId)
        .eq('orkto_conversations.user_id', userId)
        .maybeSingle();
      if (tErr) throw tErr;
      task = tData;
      conversation = tData?.orkto_conversations;

      if (!task || !conversation || conversation.user_id !== userId) {
        return res.status(404).json({ error: 'Tarefa ou conversa não encontrada' });
      }
      if (task.status !== 'pending') {
        return res.status(409).json({ error: 'Esta tarefa já foi decidida.', code: 'already_decided' });
      }

      const decidedAt = new Date().toISOString();
      const { data: updatedRows, error: updateError } = await supabase.from('orkto_approval_tasks').update({
        status: 'rejected',
        decided_at: decidedAt,
        decided_by: tenantContext.userId,
        decision_reason: reason || 'Rejeitado pelo operador',
        updated_at: decidedAt,
      }).eq('id', taskId).eq('conversation_id', conversation.id).eq('status', 'pending').select();
      if (updateError) throw updateError;
      if (!updatedRows?.length) {
        return res.status(409).json({ error: 'Esta tarefa já foi decidida.', code: 'already_decided' });
      }

      await writeAudit({
        user_id: userId, conversation_id: task.conversation_id, approval_task_id: taskId, event_type: 'approval.rejected',
        actor_type: 'human', actor_id: tenantContext.userId, event_data: { reason: reason || 'Rejeitado pelo operador', task_type: task.task_type },
      });
      task = { ...task, ...updatedRows[0] };
    } else {
      const idx = approvalTasksMem.findIndex(t => t.id === taskId && t.status === 'pending');
      if (idx === -1) return res.status(404).json({ error: 'Tarefa não encontrada' });

      task = approvalTasksMem[idx];
      conversation = conversationsMem.find(c => c.id === task.conversation_id);

      if (!conversation || conversation.user_id !== userId) {
        return res.status(404).json({ error: 'Conversa não encontrada' });
      }

      approvalTasksMem[idx] = {
        ...task,
        status: 'rejected',
        decided_at: new Date().toISOString(),
        decided_by: userId,
        decision_reason: reason || 'Rejeitado pelo operador',
      };
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao rejeitar tarefa.' });
  }
});

// POST /api/conversations/:id/send
app.post("/api/conversations/:conversationId/send", authenticate, async (req, res) => {
  if (!conversationStoreAvailable(res)) return;
  try {
    const userId = requireTenantContext(req).tenantId;
    const { conversationId } = req.params;
    if (!isUuid(conversationId)) return res.status(404).json({ error: 'Conversa não encontrada' });

    const parsedBody = sendMessageSchema.safeParse(req.body || {});
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'Conteúdo da mensagem é obrigatório (1 a 4000 caracteres).' });
    }
    const content = parsedBody.data.content;

    let conversation: any = null;

    if (supabase) {
      const { data, error } = await supabase
        .from('orkto_conversations')
        .select('*')
        .eq('id', conversationId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      conversation = data;

      if (!conversation) {
        return res.status(404).json({ error: 'Conversa não encontrada' });
      }
      if (['closed', 'archived'].includes(conversation.status)) {
        return res.status(409).json({ error: 'Esta conversa está encerrada. Reabra-a antes de enviar mensagens.', code: 'conversation_closed' });
      }

      const sentAt = new Date().toISOString();
      const message = {
        conversation_id: conversationId,
        sender_role: 'operator',
        content,
        message_type: 'text',
        sent_at: sentAt,
        direction: 'outgoing',
      };

      const { error: messageError } = await supabase.from('orkto_messages').insert(message);
      if (messageError) throw messageError;
      const { error: touchError } = await supabase.from('orkto_conversations').update({
        updated_at: sentAt,
        last_message_at: sentAt,
      }).eq('id', conversationId).eq('user_id', userId);
      if (touchError) console.error('[ERRO] send: não foi possível atualizar a conversa:', touchError.message);

      await writeAudit({
        user_id: userId, conversation_id: conversationId, event_type: 'message.sent', actor_type: 'human',
        actor_id: userId, event_data: { length: content.length },
      });
    } else {
      conversation = conversationsMem.find(c => c.id === conversationId && c.user_id === userId);

      if (!conversation) {
        return res.status(404).json({ error: 'Conversa não encontrada' });
      }
      if (['closed', 'archived'].includes(conversation.status)) {
        return res.status(409).json({ error: 'Esta conversa está encerrada. Reabra-a antes de enviar mensagens.', code: 'conversation_closed' });
      }

      messagesMem.push({
        id: crypto.randomUUID(),
        conversation_id: conversationId,
        sender_role: 'operator',
        content,
        message_type: 'text',
        sent_at: new Date().toISOString(),
        direction: 'outgoing',
      });

      conversation.updated_at = new Date().toISOString();
      conversation.last_message_at = new Date().toISOString();
    }

    res.json({ success: true });
  } catch (error) {
    console.error(`[ERRO] ${req.method} ${req.path}:`, error);
    res.status(500).json({ error: 'Erro ao enviar mensagem.' });
  }
});

// ============================================================
// END ORKTO Swarm API Routes
// ============================================================

Sentry.setupExpressErrorHandler(app);

// Always answer errors as JSON (body-parser failures used to surface as HTML pages).
app.use((error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(error);
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Corpo da requisição grande demais.', code: 'payload_too_large' });
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.', code: 'invalid_json' });
  console.error('[ERRO] Falha não tratada:', error);
  return res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' });
});

export default app;

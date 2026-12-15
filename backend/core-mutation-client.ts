import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const STAGING_REF = 'ghrjongiodziasupakrk';
const PRODUCTION_REF = 'qneqljlphgkptebsaonb';
const STAGING_PROJECT_ID = 'prj_KZm12jmZIKL3Tqnk2I9DBa9MabKc';
const PRODUCTION_PROJECT_ID = 'prj_XiwDjfbGC8sq8L8zb59lcZA4HUny';
const IDEMPOTENCY_KEY = /^[A-Za-z0-9][A-Za-z0-9:_-]{7,127}$/;

export type CoreMutationCommand =
  | 'COMPLETE_ONBOARDING' | 'UPDATE_SELF_PROFILE' | 'CREATE_CLIENT' | 'UPDATE_CLIENT' | 'ARCHIVE_CLIENT'
  | 'CREATE_CONTACT' | 'UPDATE_CONTACT'
  | 'CREATE_CATALOG_ITEM' | 'UPDATE_CATALOG_ITEM' | 'ARCHIVE_CATALOG_ITEM'
  | 'CREATE_DEAL' | 'UPDATE_DEAL' | 'CLOSE_DEAL' | 'ARCHIVE_DEAL' | 'APPROVE_WIA_ACTION' | 'REJECT_WIA_ACTION' | 'CONFIRM_WIA_SALE'
  | 'APPROVE_DRAFT_TASK' | 'REJECT_DRAFT_TASK'
  | 'CREATE_QUOTE' | 'UPDATE_QUOTE' | 'ARCHIVE_QUOTE' | 'PUBLISH_LIVE_QUOTE' | 'EXTEND_QUOTE_RETENTION'
  | 'SET_CONVERSATION_PRIORITY' | 'MARK_CONVERSATION_READ' | 'SET_CONVERSATION_STATUS'
  | 'AUDIT_MESSAGE_CONFIGURATION_REQUIRED'
  | 'READ_PLAN_CATALOG' | 'READ_BILLING_CURRENT' | 'READ_WIA_RUNTIME' | 'PREPARE_WIA_T0' | 'PREPARE_WIA_REQUEST' | 'PREPARE_WIA_REPORT'
  | 'READ_WHATSAPP_CONNECTION' | 'READ_WHATSAPP_HEALTH' | 'DISCONNECT_WHATSAPP' | 'BEGIN_WHATSAPP_CONNECTION' | 'COMPLETE_WHATSAPP_CONNECTION' | 'SET_WHATSAPP_MODE'
  | 'SEND_WHATSAPP_MESSAGE' | 'SEND_WHATSAPP_MEDIA' | 'READ_WHATSAPP_MEDIA' | 'REQUEST_COMMERCIAL_PROPOSAL' | 'BEGIN_SUBSCRIPTION_SANDBOX' | 'CHANGE_SUBSCRIPTION_SANDBOX';

export type CoreMutationResult = {
  result: string;
  commercialRequestId?:string;
  profile?: { id: string; display_name?: string };
  client?: unknown;
  client_id?: string;
  contact?: unknown;
  service?: unknown;
  service_id?: string;
  deal?: unknown;
  memory_status?: string;
  action?: unknown;
  task?: unknown;
  external_delivery?: string;
  quote?: unknown;
  quote_id?: string;
  expires_at?: string;
  conversation?: { id: string; status: string; updated_at?: string };
  messages_marked_read?: number;
  wia_run_id?: string;
  action_id?: string | null;
  live_quote?: { id: string; quote_ref: string; version: number; status: string; valid_until?: string; created_at?: string };
  token?: string;
  publicPath?: string;
  catalog?: Array<{ plan_key: string; price_cents: number | null; currency: string; price_is_public: boolean; entitlements: unknown; version: number }>;
  billing?: Record<string,unknown>;
  wia?: {provider:string;model:string;state:string;testingOnly:boolean};
  whatsapp?: Record<string,unknown>;
  media?: { mimeType: string; size: number; filename: string | null; base64: string };
  connectionId?: string;
  status?: string;
  requestId?: string;
  externalMessageId?: string;
  acceptedAt?: string;
  agent?: string;
  traceId?: string;
  runId?: string;
  serviceRunId?: string;
  path?: string;
  mode?: string;
  replayed?: boolean;
  chatPersistence?: string;
  sessionId?: string;
  report?: unknown;
  decision?: unknown;
  usage?: unknown;
  toolExecutions?: unknown[];
  salesDraft?: unknown;
};

type Environment = Record<string, string | undefined>;

/** Resolve the same Edge command endpoint for every environment, or fail closed. */
export function resolveCoreMutationEndpoint(env: Environment): string | null {
  const appEnv = env.APP_ENV?.trim().toLowerCase();
  const configured = env.VITE_SUPABASE_URL?.trim();
  if (!configured) return null;
  let url: URL;
  try { url = new URL(configured); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return null;
  const origin = url.origin;
  if (appEnv === 'staging') {
    if (origin !== `https://${STAGING_REF}.supabase.co`) return null;
    if (env.VERCEL === '1' && env.VERCEL_PROJECT_ID !== STAGING_PROJECT_ID) return null;
  } else if (appEnv === 'production') {
    if (origin !== `https://${PRODUCTION_REF}.supabase.co`) return null;
    if (env.VERCEL === '1' && env.VERCEL_PROJECT_ID !== PRODUCTION_PROJECT_ID) return null;
  } else if (appEnv === 'development') {
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const testHarness = env.NODE_ENV === 'test' && origin === 'http://orkto-test-supabase.invalid';
    const declaredRef = env.ORKTO_DEVELOPMENT_SUPABASE_REF?.trim();
    const remote = declaredRef && /^[a-z0-9]{8,32}$/.test(declaredRef)
      && ![STAGING_REF, PRODUCTION_REF].includes(declaredRef)
      && origin === `https://${declaredRef}.supabase.co`;
    if (!local && !remote && !testHarness) return null;
  } else return null;
  return `${origin}/functions/v1/orkto-core-mutations`;
}

export class CoreMutationClient {
  constructor(private readonly env: Environment, private readonly send: typeof fetch = fetch) {}

  async invoke(req: Request, res: Response, workspaceId: string, command: CoreMutationCommand, payload: unknown): Promise<CoreMutationResult | null> {
    const endpoint = resolveCoreMutationEndpoint(this.env);
    const publishableKey = this.env.VITE_SUPABASE_ANON_KEY?.trim();
    if (!endpoint || !publishableKey) {
      res.status(503).json({ error: 'Mutation Gateway indisponível.', category: 'CONFIGURATION_REQUIRED' });
      return null;
    }
    const suppliedIdempotencyKey = req.get('x-idempotency-key');
    const requiresStableIdempotencyKey = command === 'PREPARE_WIA_T0'
      || command === 'PREPARE_WIA_REQUEST' || command === 'PREPARE_WIA_REPORT';
    if (requiresStableIdempotencyKey && !suppliedIdempotencyKey) {
      res.status(400).json({ error: 'Esta solicitação da WIA precisa de uma chave estável para evitar uma execução duplicada.',
        category: 'IDEMPOTENCY_KEY_REQUIRED', requestId: req.requestId });
      return null;
    }
    const idempotencyKey = suppliedIdempotencyKey || crypto.randomUUID();
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      res.status(400).json({ error: 'Chave de operação inválida.', category: 'VALIDATION_FAILED' });
      return null;
    }
    try {
      const gateway = await this.send(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: publishableKey,
          authorization: req.get('authorization') || '', 'x-orkto-workspace': workspaceId,
          'x-idempotency-key': idempotencyKey, 'x-request-id': req.requestId || crypto.randomUUID() },
        body: JSON.stringify({ command, payload }), signal: AbortSignal.timeout(
          command==='PREPARE_WIA_REQUEST'||command==='PREPARE_WIA_REPORT'?50_000:
            command==='COMPLETE_WHATSAPP_CONNECTION'||command==='READ_WHATSAPP_HEALTH'?25_000:
            command==='READ_WHATSAPP_MEDIA'||command==='SEND_WHATSAPP_MEDIA'?45_000:10_000),
      });
      const result = await gateway.json() as { code?: string; data?: CoreMutationResult };
      if (!gateway.ok) {
        const allowed = new Set(['AUTH_REQUIRED', 'PERMISSION_DENIED', 'VALIDATION_FAILED', 'WORKSPACE_ACCESS_DENIED',
          'NOT_FOUND', 'CONFLICT', 'IDEMPOTENCY_CONFLICT', 'RATE_LIMITED', 'CONFIGURATION_REQUIRED', 'MODEL_UNAVAILABLE',
          'WHATSAPP_TEMPLATE_REQUIRED','MEDIA_TOO_LARGE','MEDIA_EXPIRED',
          'PROVIDER_REJECTED','PROVIDER_UNAVAILABLE','PROVIDER_RESPONSE_INVALID','CHAT_PERSISTENCE_UNAVAILABLE',
          'PULSO_CONFIGURATION_OR_LIMIT','MODEL_TARIFF_REQUIRED',
          'MODEL_REQUEST_REJECTED','MODEL_AUTHENTICATION_REQUIRED','MODEL_ACCESS_DENIED','MODEL_NOT_FOUND','MODEL_RATE_LIMITED','MODEL_TIMEOUT','MODEL_OUTPUT_LIMIT']);
        const code = allowed.has(result.code || '') ? result.code : 'INTERNAL_ERROR';
        const category = code;
        const explanations:Record<string,string> = {
          WHATSAPP_TEMPLATE_REQUIRED:'O WhatsApp está fora da janela de 24 h da Meta e nenhum template aprovado está configurado no servidor. Peça ao cliente que envie uma mensagem — isso reabre a janela — ou peça ao responsável pela ORKTO para configurar o template no servidor. Nada foi enviado.',
          MEDIA_TOO_LARGE:command==='SEND_WHATSAPP_MEDIA'?'O arquivo passa do limite de 5 MB para envio pelo ORKTO. Nada foi enviado.':'O arquivo é grande demais para abrir no ORKTO (limite de 16 MB). Veja no WhatsApp do celular.',
          MEDIA_EXPIRED:'A Meta não disponibiliza mais este arquivo (a mídia expira cerca de 30 dias após o envio). Peça ao cliente para reenviar.',
          CONFIGURATION_REQUIRED: command === 'PREPARE_WIA_REQUEST'
            ? 'Confira em Configurações se o Gemini está habilitado para esta empresa. A WIA também precisa estar disponível no plano da empresa.'
            : '',
          PULSO_CONFIGURATION_OR_LIMIT:'A franquia de Pulsos precisa estar aprovada e ter saldo para esta análise.',
          MODEL_TARIFF_REQUIRED:'A tarifa deste modelo ainda não foi aprovada. Nenhuma chamada de IA foi realizada.',
          MODEL_REQUEST_REJECTED:'O Google recusou o formato do pedido ao Gemini. O responsável pela ORKTO precisa verificar a configuração da integração.',
          MODEL_AUTHENTICATION_REQUIRED:'O Google recusou a chave do Gemini. O responsável pela ORKTO precisa verificar a chave configurada no servidor.',
          MODEL_ACCESS_DENIED:'O projeto Google ou a chave configurada não tem acesso a esta chamada do Gemini. O responsável pela ORKTO precisa verificar as permissões no Google AI Studio.',
          MODEL_NOT_FOUND:'O modelo Gemini configurado não está disponível para esta chave. O responsável pela ORKTO precisa conferir o modelo no Google AI Studio.',
          MODEL_RATE_LIMITED:'O Google informou que o limite de requisições ou tokens do Gemini foi atingido. Confira a cota no Google AI Studio antes de iniciar outra análise.',
          MODEL_TIMEOUT:'O Gemini demorou além do limite de espera. A consulta não foi concluída. Confira a atividade antes de tentar novamente.',
          MODEL_OUTPUT_LIMIT:'A resposta atingiu o limite de tamanho. Peça uma resposta mais curta ou divida sua pergunta.',
          MODEL_UNAVAILABLE:'O servidor não conseguiu obter uma resposta válida do Gemini. Confira o registro desta execução antes de iniciar outra análise.',
          CHAT_PERSISTENCE_UNAVAILABLE:'A gravação da conversa não foi confirmada. Consulte o histórico; repetir a mesma operação não inicia outra análise.',
        };
        res.status(gateway.status >= 400 && gateway.status < 500 ? gateway.status : 503)
          .json({ error: explanations[code || ''] || 'Não foi possível concluir a operação.', category, requestId: req.requestId });
        return null;
      }
      if (!result.data?.result) throw new Error('Invalid gateway response.');
      return result.data;
    } catch {
      res.status(503).json({ error: 'Não foi possível confirmar a operação. Atualize os dados antes de repetir.',
        category: 'mutation_gateway_unavailable', requestId: req.requestId });
      return null;
    }
  }
}

export function invokeCoreMutation(req: Request, res: Response, context: { id: string }, command: CoreMutationCommand, payload: unknown) {
  return new CoreMutationClient(process.env).invoke(req, res, context.id, command, payload);
}

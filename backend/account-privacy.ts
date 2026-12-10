// Direitos do titular (LGPD art. 18): exportação dos dados e pedido de exclusão.
//
// A exportação lê com o cliente autenticado do próprio usuário, então o RLS do
// banco decide o que ele pode ver. Dados pessoais do usuário são sempre
// exportados; os dados comerciais do workspace só vão junto quando ele é o
// dono (owner), que é quem responde por eles como controlador.
//
// A exclusão não apaga nada na hora: registra o pedido na trilha de auditoria
// para ser concluído pela operação dentro do prazo legal, porque há dados que
// precisam ser retidos (cobrança, notas, obrigações legais) e assinatura ativa
// que precisa ser cancelada antes.

export const EXPORT_FORMAT_VERSION = 1;
export const DELETION_EVENT_TYPE = 'account.deletion_requested';
export const DELETION_RESPONSE_DAYS = 15;

type QueryResult = { data: unknown; error: { code?: string; message?: string } | null };
interface Query extends PromiseLike<QueryResult> {
  select: (columns: string) => Query;
  eq: (column: string, value: unknown) => Query;
  limit: (count: number) => Query;
}
export interface PrivacyDb { from: (table: string) => Query }

export type PrivacyContext = { userId: string; workspaceId: string; role: string };
export type PrivacyUser = { id: string; email?: string | null; created_at?: string; last_sign_in_at?: string | null };

/** Tabelas comerciais exportadas para o dono do workspace (coluna workspace_id). */
export const OWNER_WORKSPACE_TABLES = [
  'clients', 'services', 'quotes', 'proposals', 'orkto_deals', 'orkto_tasks',
  'orkto_conversations', 'orkto_messages', 'orkto_approval_tasks',
] as const;

const ROW_LIMIT = 5000;
const MISSING_TABLE = new Set(['42P01', 'PGRST205']);

type Section = { rows: unknown[]; truncated?: boolean; unavailable?: string };

async function readSection(query: Query): Promise<Section> {
  const { data, error } = await query.limit(ROW_LIMIT);
  if (error) return { rows: [], unavailable: error.code && MISSING_TABLE.has(error.code) ? 'table_not_applied' : 'read_failed' };
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return rows.length >= ROW_LIMIT ? { rows, truncated: true } : { rows };
}

export async function buildAccountExport(db: PrivacyDb, ctx: PrivacyContext, user: PrivacyUser, now = new Date()) {
  const isOwner = ctx.role === 'owner';
  const personal = {
    profile: await readSection(db.from('profiles').select('*').eq('id', ctx.userId)),
    memberships: await readSection(db.from('orkto_workspace_members').select('workspace_id,role,status,created_at').eq('user_id', ctx.userId)),
    wia_chat_messages: await readSection(db.from('orkto_wia_chat_messages').select('session_id,role,content,created_at')
      .eq('workspace_id', ctx.workspaceId).eq('user_id', ctx.userId)),
  };
  const workspace: Record<string, Section> = {};
  if (isOwner) {
    for (const table of OWNER_WORKSPACE_TABLES) {
      workspace[table] = await readSection(db.from(table).select('*').eq('workspace_id', ctx.workspaceId));
    }
  }
  return {
    format: 'orkto.account-export', version: EXPORT_FORMAT_VERSION, generated_at: now.toISOString(),
    account: { id: user.id, email: user.email ?? null, created_at: user.created_at ?? null, last_sign_in_at: user.last_sign_in_at ?? null },
    workspace_id: ctx.workspaceId, role: ctx.role,
    personal_data: personal,
    workspace_data: isOwner ? workspace : null,
    notes: isOwner
      ? 'Inclui os dados comerciais do workspace porque você é o dono.'
      : 'Dados comerciais do workspace não foram incluídos: só o dono pode exportá-los.',
  };
}

export function exportFileName(now = new Date()): string {
  return `orkto-meus-dados-${now.toISOString().slice(0, 10)}.json`;
}

export function deletionAuditRow(ctx: PrivacyContext, reason: string | undefined, now = new Date()) {
  const due = new Date(now.getTime() + DELETION_RESPONSE_DAYS * 24 * 60 * 60 * 1000);
  return {
    user_id: ctx.userId, workspace_id: ctx.workspaceId, event_type: DELETION_EVENT_TYPE,
    actor_type: 'human' as const, actor_id: ctx.userId,
    event_data: { role: ctx.role, reason: reason?.trim().slice(0, 500) || null, requested_at: now.toISOString(), respond_by: due.toISOString() },
  };
}

/** Shared by the existing Edge executor and WIAOS registry. Read-only, no model or RPC. */
export const operationalReadNames = ['get_awaiting_quotes','get_followup_tasks','get_closing_deals','get_deal_history'] as const;
export type OperationalReadName = typeof operationalReadNames[number];
export type OperationalReadResult = { message: string; sourceIds: string[]; truncated: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMIT = 20;
const label = (value: unknown) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,160);
async function rows(query: any): Promise<any[]> {
  const result = await query;
  if (result.error || !Array.isArray(result.data)) throw new Error('WIA_QUERY_FAILED');
  return result.data;
}
function result(found: any[], heading: string, source: string, line: (row: any) => string): OperationalReadResult {
  const bounded:any[] = [], lines:string[] = []; let size=heading.length;
  for (const row of found.slice(0,LIMIT)) {
    const text=line(row);if(size+text.length>3600)break;
    bounded.push(row);lines.push(text);size+=text.length+1;
  }
  const truncated = found.length > bounded.length;
  return {message: bounded.length ? `${heading}\n${lines.join('\n')}${truncated ? '\nExibindo parte dos registros mais recentes da consulta; há mais resultados.' : ''}\nNenhum registro foi alterado.`
    : `${heading}\nNenhum registro elegível encontrado nesta empresa. Nenhum registro foi alterado.`,
    sourceIds: bounded.map(row => `${source}:${row.id}`), truncated};
}
export async function readOperationalT0(db: any, workspaceId: string, name: OperationalReadName,
  input: Record<string,unknown> = {}, now = new Date()): Promise<OperationalReadResult> {
  if (!UUID.test(workspaceId) || !Number.isFinite(now.getTime()) || !operationalReadNames.includes(name)) throw new Error('WIA_READ_SCOPE_INVALID');
  if (name === 'get_awaiting_quotes') {
    const found = await rows(db.from('quotes').select('id,quote_number,sent_at')
      .eq('workspace_id',workspaceId).in('status',['pending','sent','viewed']).is('archived_at',null)
      .is('approved_at',null).is('rejected_at',null).lte('sent_at',now.toISOString())
      .or(`retention_expires_at.is.null,retention_expires_at.gt.${now.toISOString()}`)
      .order('sent_at',{ascending:false}).order('id',{ascending:false}).limit(LIMIT+1));
    return result(found,'Propostas enviadas sem decisão registrada:','quote',row => `• ${label(row.quote_number || row.id)} — enviada em ${label(row.sent_at)}; ID ${row.id}.`);
  }
  if (name === 'get_followup_tasks') {
    const found = await rows(db.from('orkto_tasks').select('id,title,due_at,customer_ref')
      .eq('workspace_id',workspaceId).in('status',['open','in_progress']).is('completed_at',null).lte('due_at',now.toISOString())
      .order('due_at',{ascending:false}).order('id',{ascending:false}).limit(LIMIT+1));
    return result(found,'Acompanhamentos com prazo vencido ou atingido (UTC), conforme tarefas registradas:','task',row => `• ${label(row.title)} — prazo ${label(row.due_at)}; cliente ${label(row.customer_ref || 'não vinculado')}; ID ${row.id}.`);
  }
  if (name === 'get_closing_deals') {
    const found = await rows(db.from('orkto_deals').select('id,title,expected_close_on')
      .eq('workspace_id',workspaceId).eq('status','open').eq('stage','negotiation')
      .order('updated_at',{ascending:false}).order('id',{ascending:false}).limit(LIMIT+1));
    return result(found,'Negócios abertos em negociação. A etapa registrada não garante fechamento:','deal',row => `• ${label(row.title)} — data prevista ${label(row.expected_close_on || 'não informada')}; ID ${row.id}.`);
  }
  if (typeof input.dealId !== 'string' || !UUID.test(input.dealId)) throw new Error('WIA_IDENTIFIER_REQUIRED');
  const deal = await db.from('orkto_deals').select('id,title,status,stage').eq('workspace_id',workspaceId).eq('id',input.dealId).maybeSingle();
  if (deal.error) throw new Error('WIA_QUERY_FAILED');
  if (!deal.data) return {message:'Não encontrei esse negócio nesta empresa. Nenhum registro foi alterado.',sourceIds:[],truncated:false};
  const found = await rows(db.from('orkto_wia_events').select('id,event_type,occurred_at')
    .eq('workspace_id',workspaceId).eq('entity_type','deal').eq('entity_ref',input.dealId)
    .order('occurred_at',{ascending:false}).order('id',{ascending:false}).limit(LIMIT+1));
  const history = result(found,`Histórico de ${label(deal.data.title)} — estado ${label(deal.data.status)}, etapa ${label(deal.data.stage)}:`,
    'event',row => `• ${label(row.occurred_at)} — ${label(row.event_type)}; evento ${row.id}.`);
  return {...history,sourceIds:[`deal:${deal.data.id}`,...history.sourceIds]};
}

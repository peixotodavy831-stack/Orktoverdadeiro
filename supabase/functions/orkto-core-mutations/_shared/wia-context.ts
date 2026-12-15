function objectionTypeForMemoryQuery(message: string): string | null {
  const value = message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (/\b(caro|preco|valor|desconto|orcamento alto)\b/.test(value)) return 'price';
  if (/\b(vou pensar|depois|agora nao|sem tempo|mais tarde)\b/.test(value)) return 'timing';
  if (/\b(duvida|garantia|confianca|nao conheco|como funciona)\b/.test(value)) return 'trust_or_clarity';
  return null;
}

export async function loadContextualMemories(database: any, workspaceId: string, entities: Array<{ type: string; ref: string }>, limit = 12, intentText = '') {
  const unique = [...new Map(entities.filter(item => item.ref).map(item => [`${item.type}:${item.ref}`, item])).values()];
  let entityMemories: any[] = [];
  if (unique.length) {
    const refs = [...new Set(unique.map(item => item.ref))];
    const { data, error } = await database.from('orkto_wia_memories').select('id,memory_type,entity_type,entity_ref,content,provenance,confidence,expires_at,created_at')
      .eq('workspace_id',workspaceId).eq('status','active').in('entity_ref',refs).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
    if (error) throw error;
  const allowed = new Set(unique.map(item => `${item.type}:${item.ref}`));
  const relevant = (data || []).filter((row:any) => allowed.has(`${row.entity_type}:${row.entity_ref}`))
    .filter((row:any) => row.memory_type === 'raw_event' || row.confidence == null || Number(row.confidence) >= 0.5);
  let rawEvents = 0;
    entityMemories = relevant.slice(0,100).filter((row:any) => {
      if (row.memory_type !== 'raw_event') return true;
      rawEvents += 1;
      return rawEvents <= 2;
    }).slice(0,Math.min(20,Math.max(1,limit)));
  }
  const objectionType = objectionTypeForMemoryQuery(intentText);
  if (!objectionType || entityMemories.length >= Math.min(20,Math.max(1,limit))) return entityMemories;
  const { data: patterns, error: patternError } = await database.from('orkto_wia_memories')
    .select('id,memory_type,entity_type,entity_ref,content,provenance,confidence,expires_at,created_at')
    .eq('workspace_id',workspaceId).eq('entity_type','workspace').eq('entity_ref',workspaceId).eq('memory_type','commercial_pattern').eq('status','active')
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order('created_at',{ascending:false}).limit(50);
  if (patternError) throw patternError;
  const matchingPatterns = (patterns || []).filter((row:any)=>row.content?.objectionType === objectionType)
    .filter((row:any)=>row.confidence == null || Number(row.confidence) >= 0.6).slice(0,2);
  const allowedSlots = Math.max(0,Math.min(20,Math.max(1,limit))-entityMemories.length);
  return [...entityMemories,...matchingPatterns.slice(0,allowedSlots)];
}


export type WiaContextRefs={customerId?:string;conversationId?:string;dealId?:string;quoteId?:string};
export class WiaContextError extends Error { constructor(readonly status:number,readonly code:string){super(code);} }
export async function loadTrustedWiaContext(db:any,workspaceId:string,refs:WiaContextRefs={},message='') {
 const entities:Array<{type:string;ref:string}>=[];const sources:string[]=[];
 const customers=new Set<string>();const deals=new Set<string>();
 const definitions=[['customerId','clients','customer'],['conversationId','orkto_conversations','conversation'],['dealId','orkto_deals','deal'],['quoteId','quotes','quote']] as const;
 for(const [key,table,type] of definitions){
  const id=refs[key];if(!id)continue;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw new WiaContextError(400,'VALIDATION_FAILED');
  const columns=type==='customer'?'id':type==='deal'?'id,customer_ref':'id,customer_id,deal_id';
  let query=db.from(table).select(columns).eq('workspace_id',workspaceId).eq('id',id);
  if(type==='customer'||type==='quote')query=query.is('archived_at',null);
  const result=await query.maybeSingle();
  if(result.error)throw new WiaContextError(503,'INTERNAL_ERROR');
  if(!result.data)throw new WiaContextError(404,'NOT_FOUND');
  const row=result.data;entities.push({type,ref:id});sources.push(type+':'+id);
  if(type==='customer')customers.add(id);
  if(row.customer_id)customers.add(row.customer_id);
  if(row.deal_id)deals.add(row.deal_id);
  if(type==='deal')deals.add(id);
  if(type==='deal'&&row.customer_ref){
   if(/^[0-9a-f-]{36}$/i.test(row.customer_ref))customers.add(row.customer_ref);
   else {
    const phone=String(row.customer_ref);const digits=phone.replace(/\D/g,'');
    const match=await db.from('clients').select('id').eq('workspace_id',workspaceId).is('archived_at',null)
      .in('phone',[...new Set([phone,digits,'+'+digits])]).limit(2);
    if(match.error)throw new WiaContextError(503,'INTERNAL_ERROR');
    if((match.data||[]).length>1)throw new WiaContextError(400,'VALIDATION_FAILED');
    if(match.data?.[0])customers.add(match.data[0].id);
   }
  }
 }
 if(customers.size>1||deals.size>1)throw new WiaContextError(400,'VALIDATION_FAILED');
 // Recheck linked entities within the same workspace before using their memory.
 for(const [ids,table,type] of [[customers,'clients','customer'],[deals,'orkto_deals','deal']] as const){
  for(const id of ids){const row=await db.from(table).select('id').eq('workspace_id',workspaceId).eq('id',id).maybeSingle();
   if(row.error)throw new WiaContextError(503,'INTERNAL_ERROR');if(!row.data)throw new WiaContextError(404,'NOT_FOUND');
   entities.push({type,ref:id});sources.push(type+':'+id);
  }
 }
 const found=await loadContextualMemories(db,workspaceId,entities,10,message);
 let remaining=12000;
 const memories=found.filter((m:any)=>{const length=JSON.stringify({content:m.content,provenance:m.provenance}).length;
  if(length>4000||length>remaining)return false;remaining-=length;return true;});
 return {coveragePartial:memories.length<found.length,sourceIds:[...new Set([...sources,...memories.map((m:any)=>'memory:'+m.id)])].slice(0,30),
  relevantMemories:memories.map((m:any)=>({id:m.id,memoryType:m.memory_type,entityType:m.entity_type,entityRef:m.entity_ref,
   content:m.content,provenance:m.provenance,confidence:m.confidence})),
  recentMessages:refs.conversationId?await loadRecentConversationMessages(db,workspaceId,refs.conversationId):[]};
}

/** Últimas mensagens da conversa (cliente e empresa), curtas e em ordem, para a WIA sugerir uma resposta.
 * O texto do cliente é conteúdo não confiável: vai como dado, nunca como instrução. */
export async function loadRecentConversationMessages(db:any,workspaceId:string,conversationId:string,limit=12){
 const result=await db.from('orkto_messages').select('id,direction,content,sent_at').eq('workspace_id',workspaceId)
  .eq('conversation_id',conversationId).in('direction',['incoming','outgoing']).order('sent_at',{ascending:false}).limit(limit);
 if(result.error)throw new WiaContextError(503,'INTERNAL_ERROR');
 let remaining=6000;
 const rows=(Array.isArray(result.data)?result.data:[]).flatMap((row:any)=>{
  const text=typeof row?.content==='string'?row.content.trim().slice(0,600):'';
  if(!text||text.length>remaining)return[];remaining-=text.length;
  return[{from:row.direction==='incoming'?'cliente':'empresa',text,at:typeof row.sent_at==='string'?row.sent_at:null}];
 });
 return rows.reverse();
}

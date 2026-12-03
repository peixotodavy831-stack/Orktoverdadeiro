export type WiaSaleDraft={version:1;customerName:string;product:string;valueCents:number;stage:'negotiation'};
export type WiaChatMessage = {
  id:string; role:'user'|'assistant'; content:string; created_at:string;
  sourceIds?:string[]; provider?:string; model?:string; runId?:string; path?:string; recovered?:boolean;
  salesDraft?:WiaSaleDraft;
};
export type WiaChatTurn = {
  sessionId:string; question:string; sentAt:string; runId?:string; reply?:string;
  sourceIds?:string[]; provider?:string; model?:string;
  salesDraft?:WiaSaleDraft;
};

/** Bridge an acknowledged reply into the timeline until its readback arrives. Never invent a reply. */
export function wiaTranscript(saved:WiaChatMessage[],sessionId:string,turn:WiaChatTurn|null):WiaChatMessage[]{
  if(!turn||turn.sessionId!==sessionId)return saved;
  const result=[...saved];
  const has=(role:WiaChatMessage['role'])=>Boolean(turn.runId&&saved.some(m=>m.runId===turn.runId&&m.role===role));
  if(!has('user'))result.push({id:'sending-user',role:'user',content:turn.question,created_at:turn.sentAt});
  if(turn.reply&&!has('assistant'))result.push({id:'received-assistant',role:'assistant',content:turn.reply,created_at:turn.sentAt,
    runId:turn.runId,sourceIds:turn.sourceIds,provider:turn.provider,model:turn.model,salesDraft:turn.salesDraft});
  return result;
}

/** Old stored drafts keep their provenance; presentation does not rewrite the audit/history. */
export function wiaMessageText(content:string){
  const prefix='Rascunho para revisão — nenhuma ação foi executada.';
  const draft=content.startsWith(prefix);
  return {draft,text:draft?content.slice(prefix.length).trim():content};
}

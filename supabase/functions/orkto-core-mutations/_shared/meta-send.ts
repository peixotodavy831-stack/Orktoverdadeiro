const NUMERIC_ID=/^\d{5,30}$/;
const GRAPH_VERSION=/^v\d{1,2}\.\d{1,2}$/;
const TEMPLATE_NAME=/^[a-z0-9_]{3,100}$/;
const TEMPLATE_LANGUAGE=/^[a-z]{2}(_[A-Z]{2})?$/;

export type MetaSendFailure='authentication'|'invalid_request'|'rate_limit'|'provider_transient'|'outcome_unknown';
export class MetaSendError extends Error{
  constructor(readonly category:MetaSendFailure,readonly retryAfterMs?:number){super(category);this.name='MetaSendError'}
}

export function metaServiceWindowOpen(sentAt:unknown,now=Date.now()):boolean {
  if(typeof sentAt!=='string')return false;
  const at=Date.parse(sentAt);
  return Number.isFinite(at)&&at<=now&&now-at<24*60*60*1000;
}

/** Template aprovado para fora da janela de 24 h. Só existe no servidor: nunca VITE_* e nunca
 * valor implícito — sem META_TEMPLATE_NAME configurado o envio é bloqueado, não improvisado. */
export interface MetaTemplateConfig{name:string;language:string;paramMode:'content'|'none'}

export function metaTemplateConfig(env:{get(name:string):string|undefined}):MetaTemplateConfig|null{
  const name=(env.get('META_TEMPLATE_NAME')||'').trim();
  if(!TEMPLATE_NAME.test(name))return null;
  const language=(env.get('META_TEMPLATE_LANGUAGE')||'').trim()||'pt_BR';
  if(!TEMPLATE_LANGUAGE.test(language))return null;
  const paramMode=(env.get('META_TEMPLATE_PARAM_MODE')||'').trim()||'content';
  const allowedModes=['content','none'];
  if(!allowedModes.includes(paramMode))return null;
  return {name,language,paramMode:paramMode as MetaTemplateConfig['paramMode']};
}

export type MetaSendPlan={mode:'text'}|{mode:'template';template:MetaTemplateConfig}|{mode:'blocked'};

/** Janela de 24 h aberta: texto livre. Fechada: template configurado, ou bloqueio explícito. */
export function metaSendPlan(sentAt:unknown,env:{get(name:string):string|undefined},now=Date.now()):MetaSendPlan{
  if(metaServiceWindowOpen(sentAt,now))return {mode:'text'};
  const template=metaTemplateConfig(env);
  return template?{mode:'template',template}:{mode:'blocked'};
}

type Transport={phoneNumberId:string;recipient:string;accessToken:string;graphVersion:string};

function validateTransport(input:Transport){
  if(!NUMERIC_ID.test(input.phoneNumberId)||!NUMERIC_ID.test(input.recipient)||!input.accessToken||input.accessToken.length>8192
    ||!GRAPH_VERSION.test(input.graphVersion))throw new MetaSendError('invalid_request');
}

/** Mesma classificação de falha e o mesmo contrato "só aceitação do provedor" para texto e template. */
async function postMetaMessage(input:Transport,payload:Record<string,unknown>,send:typeof fetch){
  let response:Response;
  try{
    response=await send(`https://graph.facebook.com/${input.graphVersion}/${input.phoneNumberId}/messages`,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
      headers:{authorization:`Bearer ${input.accessToken}`,'content-type':'application/json'},
      body:JSON.stringify(payload),
    });
  }catch{throw new MetaSendError('outcome_unknown')}
  let body:unknown;try{body=await response.json()}catch{body=null}
  if(!response.ok){
    const retryAfter=Number(response.headers.get('retry-after')||'');
    const retryAfterMs=Number.isFinite(retryAfter)&&retryAfter>=0?Math.min(retryAfter*1000,3_600_000):undefined;
    const providerCode=(body as {error?:{code?:unknown}}|null)?.error?.code;
    if(response.status===401||response.status===403||providerCode===190)throw new MetaSendError('authentication');
    if(response.status===429)throw new MetaSendError('rate_limit',retryAfterMs);
    if(response.status>=500)throw new MetaSendError('provider_transient',retryAfterMs);
    throw new MetaSendError('invalid_request');
  }
  const record=body as {messages?:Array<{id?:unknown}>}|null;
  const externalMessageId=record?.messages?.[0]?.id;
  if(typeof externalMessageId!=='string'||externalMessageId.length<1||externalMessageId.length>400)
    throw new MetaSendError('outcome_unknown');
  return{externalMessageId,acceptedAt:new Date().toISOString()};
}

export async function sendMetaText(input:{
  phoneNumberId:string;recipient:string;content:string;accessToken:string;graphVersion:string;
},send:typeof fetch=fetch){
  if(!input.content.trim()||input.content.length>4000)throw new MetaSendError('invalid_request');
  validateTransport(input);
  return postMetaMessage(input,{messaging_product:'whatsapp',recipient_type:'individual',to:input.recipient,
    type:'text',text:{preview_url:false,body:input.content.trim()}},send);
}

/** Fora da janela a Meta recusa texto livre: o corpo vai como parâmetro de template aprovado. */
export async function sendMetaTemplate(input:{
  phoneNumberId:string;recipient:string;
  template:{name:string;language:string;parameters:readonly string[]};
  accessToken:string;graphVersion:string;
},send:typeof fetch=fetch){
  validateTransport(input);
  const {name,language,parameters}=input.template;
  if(!TEMPLATE_NAME.test(name)||!TEMPLATE_LANGUAGE.test(language)
    ||parameters.length>10||parameters.some(value=>!value.trim()||value.length>4000))
    throw new MetaSendError('invalid_request');
  const template:Record<string,unknown>={name,language:{code:language}};
  if(parameters.length>0)
    template.components=[{type:'body',parameters:parameters.map(value=>({type:'text',text:value}))}];
  return postMetaMessage(input,{messaging_product:'whatsapp',recipient_type:'individual',to:input.recipient,
    type:'template',template},send);
}

/** Marca a mensagem recebida como lida na Meta (tiques azuis para o cliente).
 * Retorna true só quando a Meta confirma; nunca lança, porque é apenas cortesia. */
export async function markMetaMessageRead(input:{phoneNumberId:string;messageId:string;accessToken:string;graphVersion:string},
  send:typeof fetch=fetch):Promise<boolean>{
  if(!NUMERIC_ID.test(input.phoneNumberId)||!input.messageId||input.messageId.length>400||!input.accessToken
    ||input.accessToken.length>8192||!GRAPH_VERSION.test(input.graphVersion))return false;
  try{
    const response=await send(`https://graph.facebook.com/${input.graphVersion}/${input.phoneNumberId}/messages`,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5_000),
      headers:{authorization:`Bearer ${input.accessToken}`,'content-type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',status:'read',message_id:input.messageId}),
    });
    if(!response.ok)return false;
    const body=await response.json().catch(()=>null) as {success?:unknown}|null;
    return body?.success===true;
  }catch{return false}
}

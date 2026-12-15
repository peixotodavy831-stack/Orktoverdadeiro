/** Stream bound applies even when the sender omits or lies about Content-Length. */
export async function readMetaBody(body:ReadableStream<Uint8Array>|null):Promise<Uint8Array|null>{
 if(!body)return new Uint8Array();
 const reader=body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>1_048_576){await reader.cancel();return null;}chunks.push(value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
}

/** Bind durable idempotency to normalized message content as well as its ID.
 * The DB receives only a digest, never raw text as a fingerprint. */
export async function metaMessageFingerprint(input:{eventId:string;phoneNumberId:string;wabaId:string;
 from:string;type:string;at:string;text:string|null}){
 const canonical=JSON.stringify({eventId:input.eventId,phoneNumberId:input.phoneNumberId,wabaId:input.wabaId,
  from:input.from,type:input.type,at:input.at,text:input.text});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

/** The delivery ledger returns a decision even when its RPC transport succeeds.
 * Conflicts must remain failed audit entries, never confirmed delivery. */
export function metaReceiptOutcome(decision:unknown):{
 status:'processed'|'ignored'|'failed';failureCategory:string|null;retry:boolean;
}{
 if(decision==='APPLIED'||decision==='DUPLICATE')return{status:'processed',failureCategory:null,retry:false};
 if(decision==='STALE_IGNORED'||decision==='NOT_FOUND')return{status:'ignored',failureCategory:null,retry:false};
 if(decision==='EVENT_CONFLICT'||decision==='PROVIDER_REFERENCE_CONFLICT')return{status:'failed',failureCategory:'delivery_ledger_conflict',retry:false};
 return{status:'failed',failureCategory:'delivery_decision_unrecognized',retry:true};
}

/** RPC HTTP success is not proof that the inbound message was committed. */
export function metaIngestConfirmed(value:unknown):boolean {
 const row=Array.isArray(value)?(value.length===1?value[0]:null):value;
 if(!row||typeof row!=='object')return false;
 const result=row as Record<string,unknown>;
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 return (result.decision==='APPLIED'||result.decision==='DUPLICATE')
   &&typeof result.message_id==='string'&&uuid.test(result.message_id)
   &&(result.decision==='DUPLICATE'||typeof result.conversation_id==='string'&&uuid.test(result.conversation_id));
}

/** Provider receipts must belong to the persisted conversation recipient. */
export function metaRecipientMatches(received:unknown,phone:unknown):boolean {
 if(typeof received!=='string'||typeof phone!=='string'||!/^\d{5,30}$/.test(received))return false;
 return received===phone.replace(/\D/g,'');
}

export type MetaMediaReference={media_id:string;mime_type:string|null;filename:string|null;sha256:string|null;caption:string|null};
const MEDIA_TYPES=new Set(['image','audio','video','document','sticker']);
const clean=(value:unknown,max:number)=>typeof value==='string'&&value.trim()?value.trim().slice(0,max):null;

/** Referência da mídia do WhatsApp (id, tipo, nome, legenda). O arquivo em si
 * não é baixado aqui: baixar exige o token da conexão e um bucket privado. */
export function metaMediaReference(item:{type:string}&Record<string,unknown>):MetaMediaReference|null{
 if(!MEDIA_TYPES.has(item.type))return null;
 const media=item[item.type];
 if(!media||typeof media!=='object')return null;
 const m=media as Record<string,unknown>;
 const id=clean(m.id,300);if(!id)return null;
 return{media_id:id,mime_type:clean(m.mime_type,120),filename:item.type==='document'?clean(m.filename,240):null,
  sha256:clean(m.sha256,128),caption:item.type==='sticker'||item.type==='audio'?null:clean(m.caption,1024)};
}

/** Acrescenta a legenda ao aviso já gravado, sem duplicar em reentregas. */
export function metaMediaContent(notice:string,ref:MetaMediaReference):string{
 if(!ref.caption&&!ref.filename)return notice;
 const extra=[ref.filename?`Arquivo: ${ref.filename}`:null,ref.caption?`Legenda: ${ref.caption}`:null].filter(Boolean).join('\n');
 return notice.includes(extra)?notice:`${notice}\n${extra}`;
}

const str=(value:unknown,max:number)=>typeof value==='string'&&value.trim()?value.trim().slice(0,max):null;
const obj=(value:unknown)=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const coordinate=(value:unknown,limit:number)=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=limit?value:null;

/** Tipos do WhatsApp que viram texto legível na conversa: respostas de botão e
 * de lista, localização, contato compartilhado e reação. Assim o operador e a
 * WIA veem o que o cliente escolheu, em vez de "tipo não suportado".
 * Retorna null quando o tipo não tem texto (mídia e desconhecidos). */
export function metaInboundText(item:{type:string}&Record<string,unknown>):string|null{
 switch(item.type){
  case 'text':return str(obj(item.text)?.body,65536);
  case 'button':{
   // Resposta a botão de resposta rápida de um template.
   const button=obj(item.button);const text=str(button?.text,1024)??str(button?.payload,1024);
   return text?`Resposta de botão: ${text}`:null;
  }
  case 'interactive':{
   const interactive=obj(item.interactive);
   const reply=obj(interactive?.button_reply)??obj(interactive?.list_reply);
   const title=str(reply?.title,1024);if(!title)return null;
   const description=str(reply?.description,1024);
   return `Opção escolhida: ${title}${description?` (${description})`:''}`;
  }
  case 'location':{
   const location=obj(item.location);
   const lat=coordinate(location?.latitude,90),lng=coordinate(location?.longitude,180);
   if(lat===null||lng===null)return null;
   const label=[str(location?.name,300),str(location?.address,500)].filter(Boolean).join(' · ');
   return `Localização compartilhada${label?`: ${label}`:''}\nhttps://maps.google.com/?q=${lat},${lng}`;
  }
  case 'contacts':{
   const contacts=Array.isArray(item.contacts)?item.contacts.slice(0,5):[];
   const lines=contacts.flatMap(entry=>{
    const contact=obj(entry);if(!contact)return[];
    const name=str(obj(contact.name)?.formatted_name,200);
    const phones=(Array.isArray(contact.phones)?contact.phones:[]).slice(0,3)
     .map(phone=>str(obj(phone)?.phone,40)).filter(Boolean);
    const line=[name,...phones].filter(Boolean).join(' · ');
    return line?[line]:[];
   });
   return lines.length?`Contato compartilhado:\n${lines.join('\n')}`:null;
  }
  case 'reaction':{
   const emoji=str(obj(item.reaction)?.emoji,32);
   return emoji?`Reagiu com ${emoji} a uma mensagem.`:'Removeu a reação de uma mensagem.';
  }
  default:return null;
 }
}

const MEDIA_ID=/^[A-Za-z0-9._-]{1,300}$/;
const GRAPH_VERSION=/^v\d{1,2}\.\d{1,2}$/;
const MIME=/^[a-z]+\/[a-z0-9.+-]{1,100}$/;
/** Limite para abrir no Inbox. Imagem (5 MB) e áudio (16 MB) da Meta cabem; documento grande fica no celular. */
export const META_MEDIA_MAX_BYTES=16*1024*1024;

export type MetaMediaFailure='authentication'|'not_found'|'too_large'|'invalid_response'|'provider_unavailable';
export class MetaMediaError extends Error{
  constructor(readonly category:MetaMediaFailure){super(category);this.name='MetaMediaError'}
}

/** O token da conexão só pode ir para o CDN de mídia da Meta, nunca para um host qualquer
 * que a resposta da Graph API apontar. */
export function metaMediaHostAllowed(raw:unknown):URL|null{
  if(typeof raw!=='string'||raw.length>4096)return null;
  let url:URL;try{url=new URL(raw)}catch{return null}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const host=url.hostname.toLowerCase();
  const allowed=['fbsbx.com','whatsapp.net','fbcdn.net'];
  return allowed.some(domain=>host===domain||host.endsWith(`.${domain}`))?url:null;
}

function classify(status:number):MetaMediaError{
  if(status===401||status===403)return new MetaMediaError('authentication');
  if(status===404||status===400||status===410)return new MetaMediaError('not_found');
  return new MetaMediaError('provider_unavailable');
}

async function readBounded(body:ReadableStream<Uint8Array>|null,max:number):Promise<Uint8Array>{
  if(!body)throw new MetaMediaError('invalid_response');
  const reader=body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>max){await reader.cancel();throw new MetaMediaError('too_large')}chunks.push(value)}
  }finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return bytes;
}

export function bytesToBase64(bytes:Uint8Array):string{
  let binary='';const step=0x8000;
  for(let i=0;i<bytes.length;i+=step)binary+=String.fromCharCode(...bytes.subarray(i,i+step));
  return btoa(binary);
}

/** Baixa uma mídia recebida pelo WhatsApp em dois passos (metadados na Graph API, arquivo no CDN),
 * sempre com o token da conexão e sem seguir redirecionamentos. Nada é gravado. */
export async function downloadMetaMedia(input:{mediaId:string;accessToken:string;graphVersion:string;maxBytes?:number},
  send:typeof fetch=fetch){
  const max=input.maxBytes??META_MEDIA_MAX_BYTES;
  if(!MEDIA_ID.test(input.mediaId)||!input.accessToken||input.accessToken.length>8192||!GRAPH_VERSION.test(input.graphVersion))
    throw new MetaMediaError('invalid_response');
  const headers={authorization:`Bearer ${input.accessToken}`};
  let info:Response;
  try{info=await send(`https://graph.facebook.com/${input.graphVersion}/${encodeURIComponent(input.mediaId)}`,
    {method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(10_000)})}
  catch{throw new MetaMediaError('provider_unavailable')}
  if(!info.ok)throw classify(info.status);
  let meta:Record<string,unknown>;
  try{const parsed=await info.json();if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw 0;meta=parsed}
  catch{throw new MetaMediaError('invalid_response')}
  const url=metaMediaHostAllowed(meta.url);if(!url)throw new MetaMediaError('invalid_response');
  const declared=Number(meta.file_size);
  if(Number.isFinite(declared)&&declared>max)throw new MetaMediaError('too_large');
  let file:Response;
  try{file=await send(url.href,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(20_000)})}
  catch{throw new MetaMediaError('provider_unavailable')}
  if(!file.ok)throw classify(file.status);
  const bytes=await readBounded(file.body,max);
  const declaredMime=typeof meta.mime_type==='string'?meta.mime_type.split(';')[0].trim().toLowerCase():'';
  return{mimeType:MIME.test(declaredMime)?declaredMime:'application/octet-stream',size:bytes.byteLength,bytes};
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, LoaderCircle } from 'lucide-react';
import { wiaMessageText, type WiaChatMessage } from '../adapters/wia-transcript.js';
import WiaSaleReview from './wia-sale-review.js';

function inlineText(text:string):ReactNode{
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part,i)=>part.startsWith('**')&&part.endsWith('**')
    ?<strong key={i}>{part.slice(2,-2)}</strong>:part.startsWith('`')&&part.endsWith('`')?<code key={i}>{part.slice(1,-1)}</code>:part);
}
function MessageBody({text}:{text:string}){
  return <div className="wia-message-text">{text.split(/(```[\s\S]*?```)/g).map((part,index)=>{
    if(part.startsWith('```'))return <pre key={index}><code>{part.replace(/^```[^\n]*\n?/,'').replace(/```$/,'').trimEnd()}</code></pre>;
    return part.split(/\n\s*\n/).filter(Boolean).map((block,i)=>{
      const lines=block.split('\n');
      if(lines.every(line=>/^\s*[-*] /.test(line)))return <ul key={`${index}-${i}`}>{lines.map((line,j)=><li key={j}>{inlineText(line.replace(/^\s*[-*] /,''))}</li>)}</ul>;
      if(lines.every(line=>/^\s*\d+\. /.test(line)))return <ol key={`${index}-${i}`}>{lines.map((line,j)=><li key={j}>{inlineText(line.replace(/^\s*\d+\. /,''))}</li>)}</ol>;
      return <p key={`${index}-${i}`}>{inlineText(block.replace(/^#{1,6}\s+/gm,''))}</p>;
    });
  })}</div>;
}

export default function WiaConversation({accessToken,messages,pending,loading,error,truncated,onReload,onSuggestion,reviewRequired,onReview}:{
  accessToken:string|null;
  messages:WiaChatMessage[];pending:boolean;loading:boolean;error:string|null;truncated:boolean;
  onReload:()=>void;onSuggestion:(text:string)=>void;reviewRequired:boolean;onReview:()=>void;
}){
  const viewport=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const [copied,setCopied]=useState<string|null>(null);
  const [copyError,setCopyError]=useState<string|null>(null);
  useEffect(()=>{
    const element=viewport.current;
    if(element&&(follow.current||pending))element.scrollTop=element.scrollHeight;
  },[messages.length,pending,loading]);
  async function copy(message:WiaChatMessage){
    try{await navigator.clipboard.writeText(message.content);setCopied(message.id);setCopyError(null);}
    catch{setCopyError('Não foi possível copiar. Você pode selecionar o texto da resposta.');}
  }
  return <div className="wia-chat-scroll" ref={viewport} onScroll={()=>{
    const el=viewport.current;if(el)follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<100;
  }}>
    <div className="wia-thread" aria-busy={loading}>
      {loading&&messages.length===0?<div className="wia-thread-loading" role="status"><LoaderCircle size={18} className="animate-spin"/>Carregando sua conversa…</div>:null}
      {!loading&&messages.length===0&&!error&&<div className="wia-chat-welcome">
        <img src="/wia-favicon.svg" alt="" width="56" height="56"/>
        <h2>O que vamos resolver?</h2><p>Converse com a WIA sobre sua operação.</p>
        <div className="wia-chat-suggestions">{['O que você pode fazer?','Propostas pendentes','Me ajude a organizar meu dia'].map(text=><button key={text} type="button" onClick={()=>onSuggestion(text)}>{text}</button>)}</div>
      </div>}
      {error&&<div className="wia-chat-notice" role="alert"><p>{error}</p><button type="button" disabled={pending} onClick={onReload}>Recarregar conversa</button></div>}
      <div role="log" aria-label="Conversa com a WIA" aria-live="polite" aria-relevant="additions text" className="wia-thread-messages">
        {messages.map(message=>{
          const display=message.role==='assistant'?wiaMessageText(message.content):{draft:false,text:message.content};
          return <article key={message.id} className={`wia-chat-message is-${message.role}`} aria-label={message.role==='user'?'Sua mensagem':'Resposta da WIA'}>
            {message.role==='assistant'&&<img className="wia-chat-avatar" src="/wia-favicon.svg" alt="" width="28" height="28"/>}
            <div className="wia-message-content">
              <div className="wia-message-byline"><span>{message.role==='user'?'Você':'WIA'}</span>{display.draft&&<span className="wia-draft-label">Rascunho</span>}</div>
              <MessageBody text={display.text}/>
              {message.role==='assistant'&&message.salesDraft&&message.runId&&<WiaSaleReview key={`${message.runId}:${accessToken}`} runId={message.runId} accessToken={accessToken}/>}
              {message.role==='assistant'&&<div className="wia-message-actions">
                <button type="button" onClick={()=>void copy(message)} aria-label={copied===message.id?'Resposta copiada':'Copiar resposta'} title={copied===message.id?'Copiado':'Copiar resposta'}>{copied===message.id?<Check size={15}/>:<Copy size={15}/>}</button>
                {message.runId&&<details><summary>Detalhes da resposta</summary><div><p>{message.path==='t0'?'Consulta aos seus registros, sem uso de modelo.':`${message.provider||'IA'}${message.model?` · ${message.model}`:''}`}</p>{message.sourceIds?.length?<ul>{message.sourceIds.map(id=><li key={id}>{id}</li>)}</ul>:<p>Sem registros empresariais citados.</p>}<p>Execução: {message.runId}</p></div></details>}
              </div>}
            </div>
          </article>;
        })}
        {pending&&<div className="wia-chat-message is-assistant wia-chat-thinking" role="status"><img className="wia-chat-avatar" src="/wia-favicon.svg" alt="" width="28" height="28"/><span><span className="wia-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">A WIA está preparando a resposta…</span></span></div>}
      </div>
      {copyError&&<p role="status" className="wia-chat-footnote">{copyError}</p>}
      {truncated&&<p className="wia-chat-footnote">Exibindo as mensagens mais recentes desta conversa.</p>}
      {reviewRequired&&!pending&&<button type="button" className="wia-chat-review" onClick={onReview}>Há uma ação para você revisar →</button>}
    </div>
  </div>;
}

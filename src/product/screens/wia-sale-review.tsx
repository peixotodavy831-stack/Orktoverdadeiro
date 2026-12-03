import { useEffect, useId, useRef, useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { productApi } from '../api.js';
import type { WiaSaleDraft } from '../adapters/wia-transcript';

type SavedDeal={id:string;title:string;value_cents:number;stage:string};
type Preview={draft:WiaSaleDraft;clients:Array<{id:string;name:string;phone:string}>;truncated:boolean;expired:boolean;
  confirmed:{deal:SavedDeal}|null};

export default function WiaSaleReview({runId,accessToken}:{runId:string;accessToken:string|null}){
  const panelId = useId();
  const [open,setOpen]=useState(false),[preview,setPreview]=useState<Preview|null>(null);
  const [customerId,setCustomerId]=useState(''),[phone,setPhone]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const [saved,setSaved]=useState<SavedDeal|null>(null),[attempted,setAttempted]=useState(false);
  const confirming=useRef(false),scope=useRef(accessToken);scope.current=accessToken;
  useEffect(()=>{setOpen(false);setPreview(null);setSaved(null);setCustomerId('');setPhone('');setAttempted(false);setError(null);},[accessToken,runId]);
  async function load(){
    setOpen(true);setBusy(true);setError(null);
    try{
      const data=await productApi<Preview>(`/api/wia/sales/${runId}`,accessToken);
      if(scope.current!==accessToken)return;
      setPreview(data);if(data.confirmed)setSaved(data.confirmed.deal);
      if(data.clients.length===1)setCustomerId(data.clients[0].id);
    }catch(error){if(scope.current===accessToken)setError(error instanceof Error?error.message:'Não foi possível carregar o pedido.');}
    finally{if(scope.current===accessToken)setBusy(false);}
  }
  async function confirm(){
    if(confirming.current||!preview||preview.expired||preview.truncated)return;
    confirming.current=true;setBusy(true);setError(null);setAttempted(true);
    try{
      const result=await productApi<{data:SavedDeal}>(`/api/wia/sales/${runId}/confirm`,accessToken,{
        method:'POST',headers:{'x-idempotency-key':`wia-sale:${runId}`},
        body:JSON.stringify({confirm:true,...(customerId?{customerId}:{phone})}),signal:AbortSignal.timeout(30_000),
      });
      if(scope.current!==accessToken)return;
      if(!result.data?.id)throw new Error('O servidor não confirmou o negócio salvo. Confira antes de repetir.');
      setSaved(result.data);
    }catch(error){if(scope.current===accessToken){setAttempted(false);setError(error instanceof Error?error.message:'Não foi possível confirmar.');}}
    finally{confirming.current=false;if(scope.current===accessToken)setBusy(false);}
  }
  if(!open)return <button type="button" className="wia-chat-review" aria-expanded={false} aria-controls={panelId} onClick={()=>void load()}>Revisar e registrar negociação →</button>;
  return <section id={panelId} className="wia-sale-review" aria-label="Revisão da negociação">
    <div className="mb-2 flex justify-end"><button type="button" aria-expanded={true} aria-controls={panelId} onClick={()=>setOpen(false)} className="min-h-11 px-2 text-xs font-semibold orkto-product-muted">Recolher</button></div>
    {busy&&<p role="status"><LoaderCircle className="animate-spin" size={16}/>{confirming.current?'Registrando negociação…':'Buscando cliente…'}</p>}
    {saved?<div role="status"><p><Check size={17}/><strong>Negociação registrada</strong></p><p>{saved.title} · {(saved.value_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p><p>Disponível em Negócios, na etapa Em negociação.</p><small>Registro: {saved.id}</small></div>:preview&&!busy&&<>
      <h3>Confirme o cliente</h3>
      {preview.clients.length>0?<label>Cliente cadastrado<select value={customerId} disabled={attempted} onChange={event=>setCustomerId(event.target.value)}>
        <option value="">Selecione o cliente correto</option>{preview.clients.map(client=><option value={client.id} key={client.id}>{client.name} · {client.phone}</option>)}
      </select></label>:<label>Telefone de {preview.draft.customerName}, com DDD<input type="tel" autoComplete="tel" placeholder="(11) 99999-9999" maxLength={24} disabled={attempted} value={phone} onChange={event=>setPhone(event.target.value)}/><small>Este cliente será cadastrado junto com a negociação.</small></label>}
      <p>Ao confirmar ({preview.draft.customerName}): {preview.draft.product}, total de {(preview.draft.valueCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}, em negociação.</p>
      {preview.expired?<p role="alert">Este pedido expirou. Envie novamente os dados no chat.</p>:preview.truncated?<p role="alert">Há muitos clientes com esse nome. Use o cadastro de Clientes para identificar a pessoa correta.</p>:<button type="button" className="orkto-product-primary" disabled={!customerId&&!/^\+?[\d ()-]{8,24}$/.test(phone)||(!customerId&&phone.replace(/\D/g,'').length<8)} onClick={()=>void confirm()}>{attempted?'Verificar e repetir a mesma confirmação':preview.clients.length?'Confirmar e registrar negociação':'Confirmar cadastro e negociação'}</button>}
      <small>Para corrigir produto, nome ou valor, envie um novo pedido no chat.</small>
    </>}
    {error&&<div role="alert"><p>{error}</p>{!preview&&<button type="button" onClick={()=>void load()}>Tentar carregar novamente</button>}</div>}
  </section>;
}

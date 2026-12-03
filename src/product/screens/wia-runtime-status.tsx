import { useCallback, useEffect, useState } from 'react';
import { productApi } from '../api';
import { StatusBadge } from '../ui/shared-states.js';

import { wiaRuntimeLabel } from './wia-runtime-label';

type RuntimeTone = 'success' | 'attention' | 'critical';

/** Uses the existing read-only status contract; never invokes inference. */
export default function WiaRuntimeStatus({ accessToken, onOpenSettings }: { accessToken: string | null; onOpenSettings: () => void }) {
  const [status, setStatus] = useState<{ token: string | null; label: string; tone: RuntimeTone; failed: boolean } | null>(null);
  const [checking,setChecking]=useState(false);
  const [health,setHealth]=useState<{token:string|null;label:string;tone:RuntimeTone;isError:boolean}|null>(null);

  const loadRuntime = useCallback(async () => {
    try {
      const result = await productApi<{ data?: { wia?: { state?: unknown } } }>('/api/wia/runtime', accessToken);
      const state = result.data?.wia?.state;
      const tone: RuntimeTone = state === 'configured_not_verified' || state === 'configuration_required' ? 'attention' : 'critical';
      setStatus({ token: accessToken, label: wiaRuntimeLabel(state), tone, failed: tone === 'critical' });
    } catch {
      setStatus({ token: accessToken, label: wiaRuntimeLabel(null), tone: 'critical', failed: true });
    }
  }, [accessToken]);

  async function checkProvider(){
    if(checking)return;
    setChecking(true);
    try{
      const result=await productApi<{data?:{wia?:{health?:{state:string}}}}>('/api/wia/runtime?checkProvider=1',accessToken);
      const state = result.data?.wia?.health?.state || '';
      const labels:Record<string,string>={
        metadata_accessible:'O Google respondeu e o modelo está acessível. Este teste não gera uma resposta da IA.',
        provider_timeout:'O Google não respondeu à verificação de conexão dentro do prazo. Nenhuma resposta foi gerada.',
        model_authentication_required:'O Google recusou a chave configurada. O responsável precisa revisar a chave no servidor.',
        model_access_denied:'O Google negou acesso a este modelo. Confira as permissões do projeto no AI Studio.',
        model_not_found:'O modelo configurado não foi encontrado para esta chave.',
        model_rate_limited:'O Google informou que a cota foi atingida. Confira os limites no AI Studio.',
        configuration_required:'O Gemini ainda não está configurado para esta empresa.',
        provider_unavailable:'Não foi possível estabelecer conexão com o Google.',
      };
      const tone: RuntimeTone = state === 'metadata_accessible' ? 'success' : (state === 'configuration_required' || state === 'model_rate_limited') ? 'attention' : 'critical';
      setHealth({token:accessToken,label:labels[state]||'A verificação não retornou um resultado confirmado.',tone,isError:tone==='critical'});
    }catch(error){setHealth({token:accessToken,label:error instanceof Error?error.message:'Não foi possível verificar a conexão.',tone:'critical',isError:true});}
    finally{setChecking(false);}
  }
  useEffect(() => {
    let active = true;
    productApi<{ data?: { wia?: { state?: unknown } } }>('/api/wia/runtime', accessToken)
      .then(result => {
        if (!active) return;
        const state = result.data?.wia?.state;
        const tone: RuntimeTone = state === 'configured_not_verified' || state === 'configuration_required' ? 'attention' : 'critical';
        setStatus({ token: accessToken, label: wiaRuntimeLabel(state), tone, failed: tone === 'critical' });
      })
      .catch(() => { if (active) setStatus({ token: accessToken, label: wiaRuntimeLabel(null), tone: 'critical', failed: true }); });
    return () => { active = false; };
  }, [accessToken]);
  return <section className="wia-runtime-status rounded-lg border p-3 orkto-product-border orkto-product-surface-muted" aria-label="Disponibilidade da WIA">
    {status?.token === accessToken ? (
      <div className="space-y-2">
        <StatusBadge tone={status.tone}>{status.tone === 'critical' ? 'Indisponível' : 'Atenção'}</StatusBadge>
        <p role={status.failed ? 'alert' : 'status'} className="text-sm leading-6" style={status.failed ? { color: 'var(--orkto-critical)' } : undefined}>{status.label}</p>
        {status.failed && <button type="button" onClick={() => void loadRuntime()} className="min-h-11 rounded-lg border px-3 text-xs font-semibold orkto-product-control">Tentar novamente</button>}
      </div>
    ) : <p role="status" className="text-sm leading-6">Consultando disponibilidade do modelo…</p>}
    <p className="mt-1 text-xs leading-5 orkto-product-muted">Consultas aos registros e linguagem livre têm requisitos diferentes. Uma configuração encontrada não confirma acesso ao modelo.</p>
    <button type="button" disabled={checking} onClick={()=>void checkProvider()} className="mt-2 min-h-11 rounded-lg border px-3 text-sm orkto-product-border orkto-product-control">{checking?'Verificando conexão…':'Verificar conexão Gemini'}</button>
    <p className="mt-1 text-xs leading-5 orkto-product-muted">Verificação sem geração de texto e sem consumo de Pulsos. Disponível para proprietário ou administrador.</p>
    {health?.token===accessToken&&<div className="mt-2 space-y-1"><StatusBadge tone={health.tone}>{health.tone==='success'?'Acessível':health.tone==='attention'?'Atenção':'Falha na verificação'}</StatusBadge><p role={health.isError?'alert':'status'} className="text-sm leading-6" style={health.isError?{color:'var(--orkto-critical)'}:undefined}>{health.label}</p></div>}
    <button type="button" onClick={onOpenSettings} className="mt-2 min-h-11 rounded-lg px-2 text-sm font-semibold" style={{ color: 'var(--orkto-brand-text)' }}>Ver integrações</button>
  </section>;
}

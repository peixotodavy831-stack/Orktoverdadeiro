import { useEffect, useState } from 'react';
import { productApi } from '../api';

import { wiaRuntimeLabel } from './wia-runtime-label';

/** Uses the existing read-only status contract; never invokes inference. */
export default function WiaRuntimeStatus({ accessToken, onOpenSettings }: { accessToken: string | null; onOpenSettings: () => void }) {
  const [status, setStatus] = useState<{ token: string | null; label: string } | null>(null);
  const [checking,setChecking]=useState(false);
  const [health,setHealth]=useState<{token:string|null;label:string}|null>(null);
  async function checkProvider(){
    if(checking)return;
    setChecking(true);
    try{
      const result=await productApi<{data?:{wia?:{health?:{state:string}}}}>('/api/wia/runtime?checkProvider=1',accessToken);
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
      setHealth({token:accessToken,label:labels[result.data?.wia?.health?.state||'']||'A verificação não retornou um resultado confirmado.'});
    }catch(error){setHealth({token:accessToken,label:error instanceof Error?error.message:'Não foi possível verificar a conexão.'});}
    finally{setChecking(false);}
  }
  useEffect(() => {
    let active = true;
    productApi<{ data?: { wia?: { state?: unknown } } }>('/api/wia/runtime', accessToken)
      .then(result => { if (active) setStatus({ token: accessToken, label: wiaRuntimeLabel(result.data?.wia?.state) }); })
      .catch(() => { if (active) setStatus({ token: accessToken, label: wiaRuntimeLabel(null) }); });
    return () => { active = false; };
  }, [accessToken]);
  return <section className="wia-runtime-status rounded-lg border p-3 orkto-product-border orkto-product-surface-muted" aria-label="Disponibilidade da WIA">
    <p role="status" className="text-sm leading-6">{status?.token === accessToken ? status.label : 'Consultando disponibilidade do modelo…'}</p>
    <p className="mt-1 text-xs leading-5 orkto-product-muted">Consultas aos registros e linguagem livre têm requisitos diferentes. Uma configuração encontrada não confirma acesso ao modelo.</p>
    <button type="button" disabled={checking} onClick={()=>void checkProvider()} className="mt-2 min-h-11 rounded-lg border px-3 text-sm orkto-product-border orkto-product-control">{checking?'Verificando conexão…':'Verificar conexão Gemini'}</button>
    <p className="mt-1 text-xs leading-5 orkto-product-muted">Verificação sem geração de texto e sem consumo de Pulsos. Disponível para proprietário ou administrador.</p>
    {health?.token===accessToken&&<p role="status" className="mt-2 text-sm leading-6">{health.label}</p>}
    <button type="button" onClick={onOpenSettings} className="mt-2 min-h-11 rounded-lg px-2 text-sm font-semibold" style={{ color: 'var(--orkto-brand-text)' }}>Ver integrações</button>
  </section>;
}

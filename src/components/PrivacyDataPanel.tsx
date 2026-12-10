import React, { useState } from 'react';
import { Download, ShieldCheck, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

async function authHeader(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Sua sessão expirou. Entre novamente.');
  return { Authorization: `Bearer ${session.access_token}` };
}

/** Direitos do titular (LGPD): baixar os dados e pedir a exclusão da conta. */
export default function PrivacyDataPanel() {
  const [exporting, setExporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const downloadData = async () => {
    setExporting(true); setMessage(null);
    try {
      const response = await fetch('/api/account/export', { headers: await authHeader() });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || 'Não foi possível gerar a exportação.');
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] || 'orkto-meus-dados.json';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      setMessage({ kind: 'ok', text: 'Seus dados foram baixados.' });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Não foi possível gerar a exportação.' });
    } finally { setExporting(false); }
  };

  const requestDeletion = async () => {
    setRequesting(true); setMessage(null);
    try {
      const response = await fetch('/api/account/deletion-request', {
        method: 'POST', headers: { ...(await authHeader()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, reason: reason.trim() || undefined }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Não foi possível registrar o pedido.');
      setConfirming(false); setReason('');
      setMessage({ kind: 'ok', text: payload?.message || 'Recebemos seu pedido de exclusão.' });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Não foi possível registrar o pedido.' });
    } finally { setRequesting(false); }
  };

  return (
    <section className="rounded-3xl border p-6 orkto-product-border orkto-product-surface space-y-4" aria-labelledby="settings-privacy-title">
      <h3 id="settings-privacy-title" className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck size={20} aria-hidden="true" />Privacidade e seus dados</h3>
      <p className="max-w-2xl text-sm leading-6 orkto-product-muted">
        Você pode baixar uma cópia dos seus dados a qualquer momento. Se você é o dono da empresa, a cópia inclui clientes, propostas e conversas.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={downloadData} disabled={exporting} className="inline-flex min-h-11 items-center gap-2 rounded-full border px-5 orkto-product-border">
          <Download size={16} aria-hidden="true" />{exporting ? 'Gerando arquivo…' : 'Baixar meus dados'}
        </button>
        {!confirming && (
          <button type="button" onClick={() => { setConfirming(true); setMessage(null); }} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-red-500/40 px-5 text-red-500">
            <Trash2 size={16} aria-hidden="true" />Pedir exclusão da conta
          </button>
        )}
      </div>
      {confirming && (
        <div className="space-y-3 rounded-2xl border border-red-500/30 p-4" role="group" aria-labelledby="privacy-delete-title">
          <p id="privacy-delete-title" className="text-sm font-semibold">Excluir sua conta e seus dados?</p>
          <p className="text-sm leading-6 orkto-product-muted">
            Concluímos em até 15 dias e avisamos pelo seu e-mail. Antes, baixe seus dados se quiser guardar uma cópia.
            Registros que a lei obriga a manter, como cobranças, são guardados pelo prazo legal.
          </p>
          <label className="block text-sm">
            <span className="orkto-product-muted">Motivo (opcional)</span>
            <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={2}
              className="mt-1 w-full rounded-xl border p-3 text-sm orkto-product-border bg-transparent" />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={requestDeletion} disabled={requesting} className="min-h-11 rounded-full bg-red-600 px-5 font-semibold text-white">
              {requesting ? 'Enviando…' : 'Confirmar pedido de exclusão'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={requesting} className="min-h-11 rounded-full border px-5 orkto-product-border">Cancelar</button>
          </div>
        </div>
      )}
      {message && <p role="status" className={`text-sm ${message.kind === 'error' ? 'text-red-500' : 'text-emerald-500'}`}>{message.text}</p>}
    </section>
  );
}

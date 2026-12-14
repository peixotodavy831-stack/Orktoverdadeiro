import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Loader2, Mic, Video } from 'lucide-react';
import { whatsappMediaKind, whatsappMediaLabel, type WhatsAppMediaReference } from '../../product/whatsapp-media';

type Props = { conversationId: string; messageId: string; media: WhatsAppMediaReference; providerType?: unknown };

/** Abre sob demanda a mídia que o cliente mandou: o arquivo vem da Meta só quando o operador pede. */
export default function WhatsAppMediaAttachment({ conversationId, messageId, media, providerType }: Props) {
  const kind = whatsappMediaKind(media.mime_type, providerType);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const load = async () => {
    setState('loading'); setError('');
    try {
      const token = (await import('../../lib/supabase').then(m => m.supabase.auth.getSession())
        .then(s => s.data.session?.access_token).catch(() => null)) || null;
      if (!token) throw new Error('Entre novamente para abrir o arquivo.');
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/media`,
        { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'Não foi possível abrir o arquivo agora.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url; setObjectUrl(url);
      if (kind === 'document') {
        const link = document.createElement('a');
        link.href = url; link.download = media.filename || 'arquivo-whatsapp'; link.rel = 'noopener';
        document.body.appendChild(link); link.click(); link.remove();
      }
      setState('ready');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o arquivo agora.');
      setState('error');
    }
  };

  const Icon = kind === 'image' ? ImageIcon : kind === 'audio' ? Mic : kind === 'video' ? Video : FileText;
  return (
    <div className="mt-2 space-y-2" data-testid="whatsapp-media">
      {state === 'ready' && objectUrl && kind === 'image' && (
        <img src={objectUrl} alt={media.caption || 'Imagem recebida no WhatsApp'} className="max-h-72 max-w-full rounded-xl border border-zinc-700/40 object-contain" />
      )}
      {state === 'ready' && objectUrl && kind === 'audio' && <audio controls src={objectUrl} className="w-full max-w-xs" />}
      {state === 'ready' && objectUrl && kind === 'video' && <video controls src={objectUrl} className="max-h-72 max-w-full rounded-xl" />}
      {(state !== 'ready' || kind === 'document') && (
        <button type="button" onClick={load} disabled={state === 'loading'}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-zinc-600/50 bg-zinc-900/40 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-900/70 disabled:opacity-60">
          {state === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : kind === 'document' ? <Download className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
          {state === 'loading' ? 'Abrindo…' : whatsappMediaLabel(kind, media.filename)}
        </button>
      )}
      {state === 'error' && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

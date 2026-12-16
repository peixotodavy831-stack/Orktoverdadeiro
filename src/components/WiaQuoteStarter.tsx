import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Sparkles, Square, Trash2, PencilLine } from 'lucide-react';
import { supabase } from '../lib/supabase';

export type WiaPriceSource = 'catalog' | 'suggested' | 'missing';

export interface WiaQuoteDraft {
  clientName: string;
  clientPhone: string;
  title: string;
  items: Array<{ catalogItemId?: string; name: string; description: string; quantity: number; unitPrice: number; discount: number; priceSource: WiaPriceSource }>;
  notes: string;
  validValueDays: number;
  paymentInstructions: string;
  whatsappMessage: string;
  missingInfo: string[];
  transcript: string;
  total: number;
}

interface Props {
  onDraft: (draft: WiaQuoteDraft) => void;
  onManual: () => void;
}

const MAX_AUDIO_SECONDS = 120;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** First screen of "Nova proposta": the user tells WIA what the client wants and WIA builds the whole quote. */
export default function WiaQuoteStarter({ onDraft, onManual }: Props) {
  const [text, setText] = useState('');
  const [audio, setAudio] = useState<Blob | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    recorderRef.current?.stream.getTracks().forEach(track => track.stop());
  }, []);

  const stopRecording = () => {
    recorderRef.current?.stop();
    if (timerRef.current) window.clearInterval(timerRef.current);
    setRecording(false);
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este aparelho não permite gravar áudio aqui. Escreva ou cole a mensagem do cliente.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        setAudio(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
      };
      recorderRef.current = recorder;
      recorder.start();
      setAudio(null);
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds(value => {
          if (value + 1 >= MAX_AUDIO_SECONDS) stopRecording();
          return value + 1;
        });
      }, 1000);
    } catch {
      setError('Não consegui usar o microfone. Libere a permissão ou escreva o pedido.');
    }
  };

  const submit = async () => {
    if (loading) return;
    if (!audio && text.trim().length < 3) {
      setError('Conte o que o cliente quer, cole a mensagem dele ou grave um áudio.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (text.trim()) body.text = text.trim();
      if (audio) body.audio = { mimeType: audio.type || 'audio/webm', base64: await blobToBase64(audio) };
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const response = await fetch('/api/wia/quote-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.draft) throw new Error(payload?.error || 'A WIA não conseguiu montar a proposta agora.');
      onDraft(payload.draft as WiaQuoteDraft);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'A WIA não conseguiu montar a proposta agora.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl space-y-5">
      <div>
        <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-orange-500" />
          A WIA monta a proposta pra você
        </h3>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Conte o que o cliente quer, cole a mensagem que ele mandou no WhatsApp ou grave um áudio. A WIA devolve a proposta completa, com itens, preços e a mensagem pronta. Você só revisa.
        </p>
      </div>

      <div>
        <label htmlFor="wia-quote-request" className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1.5">O que o cliente precisa?</label>
        <textarea
          id="wia-quote-request"
          value={text}
          onChange={event => setText(event.target.value)}
          rows={5}
          maxLength={6000}
          disabled={loading}
          placeholder="Ex: Carlos Souza, (61) 99999-0000, Gol 2015. Trocar embreagem e fazer alinhamento. Ele quer pagar no Pix."
          className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/35"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {!recording ? (
          <button type="button" onClick={startRecording} disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 text-sm font-bold text-zinc-700 dark:text-zinc-200 hover:border-orange-400 disabled:opacity-50">
            <Mic className="w-4 h-4 text-orange-500" />
            {audio ? 'Gravar de novo' : 'Gravar áudio'}
          </button>
        ) : (
          <button type="button" onClick={stopRecording}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-red-600 text-white text-sm font-bold">
            <Square className="w-4 h-4" />
            Parar ({seconds}s)
          </button>
        )}
        {audio && !recording && (
          <span className="inline-flex items-center gap-2 text-xs text-zinc-500">
            Áudio gravado
            <button type="button" onClick={() => setAudio(null)} aria-label="Apagar áudio" className="p-1 rounded hover:text-red-500">
              <Trash2 className="w-4 h-4" />
            </button>
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm rounded-2xl border p-3 orkto-product-border" style={{ color: 'var(--orkto-critical)' }}>{error}</p>
      )}

      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button type="button" onClick={submit} disabled={loading || recording}
          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-extrabold disabled:opacity-60">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? 'A WIA está montando a proposta…' : 'Montar proposta com a WIA'}
        </button>
        <button type="button" onClick={onManual} disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 text-sm font-bold text-zinc-600 dark:text-zinc-300">
          <PencilLine className="w-4 h-4" />
          Preencher na mão
        </button>
      </div>
    </div>
  );
}

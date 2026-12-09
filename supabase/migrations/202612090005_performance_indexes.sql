-- D-07: indices compostos faltantes e remocao do redundante. Idempotente.
-- Obs.: CREATE INDEX comum (nao CONCURRENTLY) para rodar dentro da transacao da migracao;
-- as tabelas ainda sao pequenas. Em tabela grande, crie manualmente com CONCURRENTLY.
CREATE INDEX IF NOT EXISTS idx_quotes_user_created ON public.quotes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_user_status ON public.quotes (user_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_records_user_id ON public.payment_records (user_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_quote_id ON public.payment_records (quote_id) WHERE quote_id IS NOT NULL;

-- Mensagens nao lidas por conversa (contagem de nao lidas e "ultima nao lida").
CREATE INDEX IF NOT EXISTS orkto_messages_unread_idx
  ON public.orkto_messages (conversation_id, direction) WHERE read_at IS NULL;

-- Redundante com o UNIQUE de proposals.slug (proposals_slug_key).
DROP INDEX IF EXISTS public.idx_proposals_slug;

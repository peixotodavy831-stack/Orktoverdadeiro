-- Fase B (somente schema): ciclo de envio e conexoes de canal. Idempotente.

-- 1) Outbox de entrega em orkto_messages. delivery_status NULL = mensagem sem envio
--    (incoming/internal ou legada). So 'sent' com ack do provedor.
ALTER TABLE public.orkto_messages
  ADD COLUMN IF NOT EXISTS delivery_status text CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'failed', 'read')),
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- Fila de trabalho do futuro worker de envio.
CREATE INDEX IF NOT EXISTS orkto_messages_outbox_idx
  ON public.orkto_messages (created_at) WHERE delivery_status IN ('queued', 'failed');

-- 2) channel_connections: mapeia instancia/numero do provedor para o tenant (C-05).
--    Nenhum segredo em texto claro: secret_ref e apenas uma referencia (ex.: nome do
--    segredo no Vault/variavel de ambiente), nunca o valor.
CREATE TABLE IF NOT EXISTS public.channel_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  external_instance text NOT NULL,
  phone_number_e164 text CHECK (phone_number_e164 IS NULL OR phone_number_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'connected', 'disconnected', 'error')),
  secret_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_instance)
);

CREATE INDEX IF NOT EXISTS channel_connections_user_idx ON public.channel_connections (user_id);

ALTER TABLE public.channel_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS channel_connections_select_own ON public.channel_connections;
CREATE POLICY channel_connections_select_own ON public.channel_connections
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Sem escrita para authenticated; leitura por coluna, sem expor secret_ref ao navegador.
REVOKE ALL ON TABLE public.channel_connections FROM anon, authenticated;
GRANT SELECT (id, user_id, provider, external_instance, phone_number_e164, status, created_at)
  ON TABLE public.channel_connections TO authenticated;

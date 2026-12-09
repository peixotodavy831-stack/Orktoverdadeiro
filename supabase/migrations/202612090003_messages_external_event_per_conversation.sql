-- D-05: o indice unico de external_event_id era GLOBAL; ids de evento iguais em
-- tenants/instancias diferentes colidiam (23505) e a mensagem de um tenant era descartada.
-- Nova regra: unicidade por conversa, UNIQUE (conversation_id, external_event_id).
-- Por que conversation_id e nao user_id: orkto_messages nao tem user_id; a conversa
-- pertence a um unico usuario (orkto_conversations.user_id) e e unica por
-- (user_id, source_channel, contact_phone), entao a unicidade por conversa e
-- implicitamente por tenant+canal+contato sem denormalizar user_id.
-- Indice NAO parcial de proposito: NULLs sao distintos em indices unicos (mensagens sem
-- evento externo continuam livres) e o ON CONFLICT (conversation_id, external_event_id)
-- do PostgREST/supabase-js consegue inferir o indice (um indice parcial exigiria predicado).
-- Seguro para dados existentes: o indice global antigo ja garante que nao ha
-- duplicata por conversa; o novo e criado ANTES de remover o antigo (sem janela sem protecao).
-- Idempotente.
CREATE UNIQUE INDEX IF NOT EXISTS orkto_messages_conv_event_uidx
  ON public.orkto_messages (conversation_id, external_event_id);

DROP INDEX IF EXISTS public.orkto_messages_external_event_uidx;

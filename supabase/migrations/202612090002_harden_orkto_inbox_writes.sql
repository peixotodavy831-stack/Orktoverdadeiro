-- D-02: a escrita nas tabelas de ciclo conversacional passa a ser exclusiva da API
-- (service role, que ignora RLS). O usuario autenticado so le.
-- Antes: authenticated podia INSERT/UPDATE em orkto_messages e orkto_approval_tasks e
-- INSERT em orkto_audit_log (forjar aprovacao, mensagem 'bot', auditoria falsa).
-- Idempotente.

-- Policies de escrita (o grant padrao do Supabase nao e garantido, entao revogamos tambem).
DROP POLICY IF EXISTS "orkto_messages_insert_own" ON public.orkto_messages;
DROP POLICY IF EXISTS "orkto_messages_update_own" ON public.orkto_messages;
DROP POLICY IF EXISTS "orkto_approval_tasks_insert_own" ON public.orkto_approval_tasks;
DROP POLICY IF EXISTS "orkto_approval_tasks_update_own" ON public.orkto_approval_tasks;
DROP POLICY IF EXISTS "orkto_audit_log_insert_own" ON public.orkto_audit_log;

REVOKE ALL ON TABLE public.orkto_messages FROM anon, authenticated;
REVOKE ALL ON TABLE public.orkto_approval_tasks FROM anon, authenticated;
REVOKE ALL ON TABLE public.orkto_audit_log FROM anon, authenticated;
GRANT SELECT ON TABLE public.orkto_messages TO authenticated;
GRANT SELECT ON TABLE public.orkto_approval_tasks TO authenticated;
GRANT SELECT ON TABLE public.orkto_audit_log TO authenticated;

-- Trilha de auditoria append-only. Permanecem permitidos apenas roles de servico/dono:
-- service_role, postgres e supabase_admin. As acoes referenciais (ON DELETE SET NULL
-- ao apagar conversa/tarefa e CASCADE ao apagar o usuario) rodam como dono da tabela
-- (postgres), portanto continuam funcionando.
CREATE OR REPLACE FUNCTION public.orkto_audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'orkto_audit_log e append-only' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS orkto_audit_log_append_only ON public.orkto_audit_log;
CREATE TRIGGER orkto_audit_log_append_only
  BEFORE UPDATE OR DELETE ON public.orkto_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.orkto_audit_log_append_only();

-- D-02: authenticated so le orkto_messages/orkto_approval_tasks/orkto_audit_log;
-- audit_log e append-only para roles que nao sao de servico. Fixtures revertidos.
BEGIN;
DO $test$
DECLARE
  uid uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  conv uuid := gen_random_uuid(); task uuid := gen_random_uuid(); msg uuid := gen_random_uuid();
  audit uuid := gen_random_uuid(); denied boolean; n integer;
BEGIN
  INSERT INTO auth.users(id) VALUES (uid), (other);
  INSERT INTO public.orkto_conversations(id,user_id,contact_name,contact_phone) VALUES (conv,uid,'Teste','+5511999990000');
  INSERT INTO public.orkto_messages(id,conversation_id,sender_role,content,direction) VALUES (msg,conv,'contact','oi','incoming');
  INSERT INTO public.orkto_approval_tasks(id,conversation_id,bot_name,proposed_content,reason,policy_applied) VALUES (task,conv,'hunter','x','r','p');
  INSERT INTO public.orkto_audit_log(id,user_id,conversation_id,approval_task_id,event_type,actor_type) VALUES (audit,uid,conv,task,'t','system');

  -- Sessao do dono: le o que e dele.
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.orkto_messages; IF n <> 1 THEN RAISE EXCEPTION 'D-02: dono deveria ler 1 mensagem (%)', n; END IF;
  SELECT count(*) INTO n FROM public.orkto_approval_tasks; IF n <> 1 THEN RAISE EXCEPTION 'D-02: dono deveria ler 1 tarefa (%)', n; END IF;
  SELECT count(*) INTO n FROM public.orkto_audit_log; IF n <> 1 THEN RAISE EXCEPTION 'D-02: dono deveria ler 1 auditoria (%)', n; END IF;

  -- Escritas diretas negadas.
  denied := false;
  BEGIN INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction) VALUES (conv,'bot','forjada','outgoing');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: INSERT em orkto_messages permitido'; END IF;
  denied := false;
  BEGIN UPDATE public.orkto_messages SET read_at = now() WHERE id = msg;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: UPDATE em orkto_messages permitido'; END IF;
  denied := false;
  BEGIN INSERT INTO public.orkto_approval_tasks(conversation_id,bot_name,proposed_content,reason,policy_applied,status) VALUES (conv,'b','x','r','p','approved');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: INSERT em orkto_approval_tasks permitido'; END IF;
  denied := false;
  BEGIN UPDATE public.orkto_approval_tasks SET status = 'approved' WHERE id = task;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: UPDATE em orkto_approval_tasks permitido'; END IF;
  denied := false;
  BEGIN INSERT INTO public.orkto_audit_log(user_id,event_type,actor_type) VALUES (uid,'forjado','bot');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: INSERT em orkto_audit_log permitido'; END IF;
  denied := false;
  BEGIN DELETE FROM public.orkto_audit_log WHERE id = audit;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: DELETE em orkto_audit_log permitido'; END IF;
  RESET ROLE;

  -- Outro usuario nao ve nada.
  PERFORM set_config('request.jwt.claim.sub', other::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.orkto_messages; IF n <> 0 THEN RAISE EXCEPTION 'D-02: vazamento entre tenants (mensagens)'; END IF;
  SELECT count(*) INTO n FROM public.orkto_audit_log; IF n <> 0 THEN RAISE EXCEPTION 'D-02: vazamento entre tenants (auditoria)'; END IF;
  RESET ROLE;

  -- anon nao le nem escreve.
  SET LOCAL ROLE anon;
  denied := false;
  BEGIN PERFORM 1 FROM public.orkto_messages; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: anon leu orkto_messages'; END IF;
  RESET ROLE;

  -- Service role continua escrevendo mensagem, tarefa e auditoria.
  SET LOCAL ROLE service_role;
  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction) VALUES (conv,'operator','ok','outgoing');
  UPDATE public.orkto_approval_tasks SET status = 'approved' WHERE id = task;
  INSERT INTO public.orkto_audit_log(user_id,event_type,actor_type) VALUES (uid,'approval.approved','human');
  RESET ROLE;

  -- Append-only: um role comum com UPDATE/DELETE concedido (e policy) ainda e barrado pelo trigger.
  CREATE ROLE orkto_probe NOLOGIN;
  GRANT USAGE ON SCHEMA public TO orkto_probe;
  GRANT SELECT, UPDATE, DELETE ON public.orkto_audit_log TO orkto_probe;
  CREATE POLICY orkto_probe_all ON public.orkto_audit_log TO orkto_probe USING (true) WITH CHECK (true);
  SET LOCAL ROLE orkto_probe;
  denied := false;
  BEGIN UPDATE public.orkto_audit_log SET event_type = 'adulterado' WHERE id = audit;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: UPDATE em orkto_audit_log nao foi bloqueado pelo trigger'; END IF;
  denied := false;
  BEGIN DELETE FROM public.orkto_audit_log WHERE id = audit;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-02: DELETE em orkto_audit_log nao foi bloqueado pelo trigger'; END IF;
  RESET ROLE;

  -- Acoes referenciais continuam funcionando: apagar a conversa zera conversation_id da trilha...
  DELETE FROM public.orkto_conversations WHERE id = conv;
  IF (SELECT conversation_id FROM public.orkto_audit_log WHERE id = audit) IS NOT NULL THEN
    RAISE EXCEPTION 'D-02: ON DELETE SET NULL nao funcionou';
  END IF;
  -- ... e apagar o usuario remove a trilha (comportamento atual, ver D-09).
  DELETE FROM auth.users WHERE id = uid;
  IF EXISTS (SELECT 1 FROM public.orkto_audit_log WHERE user_id = uid) THEN RAISE EXCEPTION 'D-02: cascata do usuario falhou'; END IF;
END $test$;
ROLLBACK;

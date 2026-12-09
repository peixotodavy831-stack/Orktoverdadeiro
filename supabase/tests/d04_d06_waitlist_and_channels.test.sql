-- D-04 (waitlist) e Fase B (channel_connections, colunas de entrega). Fixtures revertidos.
BEGIN;
DO $test$
DECLARE
  uid uuid := gen_random_uuid(); other uuid := gen_random_uuid(); n integer; denied boolean; code text; cid uuid := gen_random_uuid();
BEGIN
  -- waitlist: servico escreve, referral_code gerado, e-mail unico; anon/authenticated sem acesso.
  SET LOCAL ROLE service_role;
  INSERT INTO public.waitlist(email, name) VALUES ('a@example.com', 'A') RETURNING referral_code INTO code;
  IF code IS NULL THEN RAISE EXCEPTION 'D-04: referral_code nao gerado'; END IF;
  denied := false;
  BEGIN INSERT INTO public.waitlist(email) VALUES ('a@example.com'); EXCEPTION WHEN unique_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'D-04: e-mail duplicado aceito'; END IF;
  RESET ROLE;
  FOR n IN 1..2 LOOP
    SET LOCAL ROLE anon;
    IF n = 2 THEN RESET ROLE; SET LOCAL ROLE authenticated; END IF;
    denied := false;
    BEGIN PERFORM 1 FROM public.waitlist; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RAISE EXCEPTION 'D-04: waitlist legivel por role de cliente'; END IF;
    denied := false;
    BEGIN INSERT INTO public.waitlist(email) VALUES ('x@example.com'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RAISE EXCEPTION 'D-04: waitlist gravavel por role de cliente'; END IF;
    RESET ROLE;
  END LOOP;

  -- channel_connections: select proprio (sem secret_ref), sem escrita, instancia unica por provedor.
  INSERT INTO auth.users(id) VALUES (uid), (other);
  INSERT INTO public.channel_connections(id,user_id,provider,external_instance,phone_number_e164,secret_ref) VALUES (cid,uid,'evolution','inst-1','+5511999990000','vault:inst-1');
  denied := false;
  BEGIN INSERT INTO public.channel_connections(user_id,provider,external_instance) VALUES (other,'evolution','inst-1'); EXCEPTION WHEN unique_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: (provider, external_instance) duplicado aceito'; END IF;
  denied := false;
  BEGIN INSERT INTO public.channel_connections(user_id,provider,external_instance,phone_number_e164) VALUES (uid,'evolution','inst-2','11999990000'); EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: telefone fora de E.164 aceito'; END IF;

  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM (SELECT id, provider, external_instance, status FROM public.channel_connections) s; IF n <> 1 THEN RAISE EXCEPTION 'Fase B: dono deveria ver 1 conexao (%)', n; END IF;
  denied := false;
  BEGIN PERFORM secret_ref FROM public.channel_connections; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: secret_ref legivel por authenticated'; END IF;
  denied := false;
  BEGIN INSERT INTO public.channel_connections(user_id,provider,external_instance) VALUES (uid,'evolution','inst-3'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: authenticated inseriu em channel_connections'; END IF;
  denied := false;
  BEGIN UPDATE public.channel_connections SET status = 'connected'; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: authenticated atualizou channel_connections'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', other::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM (SELECT id FROM public.channel_connections) s; IF n <> 0 THEN RAISE EXCEPTION 'Fase B: vazamento entre tenants'; END IF;
  RESET ROLE;

  -- Colunas de entrega em orkto_messages.
  denied := false;
  INSERT INTO public.orkto_conversations(id,user_id,contact_name,contact_phone) VALUES (gen_random_uuid(),uid,'T','+5511999990009');
  BEGIN
    INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,delivery_status)
      SELECT id,'operator','x','outgoing','invalido' FROM public.orkto_conversations WHERE user_id = uid;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Fase B: delivery_status invalido aceito'; END IF;
  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,delivery_status)
    SELECT id,'operator','x','outgoing','queued' FROM public.orkto_conversations WHERE user_id = uid;
  IF (SELECT attempts FROM public.orkto_messages WHERE delivery_status = 'queued' LIMIT 1) <> 0 THEN RAISE EXCEPTION 'Fase B: attempts deveria iniciar em 0'; END IF;
END $test$;
ROLLBACK;

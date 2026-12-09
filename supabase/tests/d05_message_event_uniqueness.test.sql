-- D-05: external_event_id e unico por conversa (nao mais global). Fixtures revertidos.
BEGIN;
DO $test$
DECLARE
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); dup boolean := false; n integer;
BEGIN
  IF to_regclass('public.orkto_messages_external_event_uidx') IS NOT NULL THEN
    RAISE EXCEPTION 'D-05: indice unico global ainda existe';
  END IF;
  INSERT INTO auth.users(id) VALUES (u1), (u2);
  INSERT INTO public.orkto_conversations(id,user_id,contact_name,contact_phone) VALUES (c1,u1,'A','+5511999990001'), (c2,u2,'B','+5511999990002');

  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,external_event_id) VALUES (c1,'contact','a','incoming','evt-1');
  -- Mesmo id de evento em outra conversa/tenant: permitido.
  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,external_event_id) VALUES (c2,'contact','b','incoming','evt-1');
  -- Mesmo id na mesma conversa: duplicata.
  BEGIN
    INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,external_event_id) VALUES (c1,'contact','a2','incoming','evt-1');
  EXCEPTION WHEN unique_violation THEN dup := true; END;
  IF NOT dup THEN RAISE EXCEPTION 'D-05: duplicata na mesma conversa aceita'; END IF;
  -- ON CONFLICT por (conversation_id, external_event_id) e inferivel e ignora a duplicata.
  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction,external_event_id) VALUES (c1,'contact','a3','incoming','evt-1')
    ON CONFLICT (conversation_id, external_event_id) DO NOTHING;
  SELECT count(*) INTO n FROM public.orkto_messages WHERE conversation_id = c1; IF n <> 1 THEN RAISE EXCEPTION 'D-05: esperava 1 mensagem em c1 (%)', n; END IF;
  -- Mensagens sem external_event_id continuam livres.
  INSERT INTO public.orkto_messages(conversation_id,sender_role,content,direction) VALUES (c1,'operator','x','outgoing'), (c1,'operator','y','outgoing');
END $test$;
ROLLBACK;

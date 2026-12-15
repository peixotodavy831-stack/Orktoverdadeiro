-- Inbox em tempo real: publica conversas e mensagens no Supabase Realtime.
-- O cliente só recebe linhas que a RLS de SELECT já libera (membro do workspace)
-- e usa o evento apenas para reler a API autenticada (src/product/adapters/inbox-realtime.ts).
-- Em Postgres sem Supabase (CI local) a publicação não existe e nada é feito.
begin;
do $$
declare v_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach v_table in array array['orkto_conversations','orkto_messages'] loop
    if not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;
commit;

select jsonb_build_object(
'migrations',(select jsonb_agg(to_jsonb(m)) from (select version,name from supabase_migrations.schema_migrations order by version) m),
'workspace_columns',(select jsonb_agg(jsonb_build_object('table',table_name,'column',column_name)) from information_schema.columns where table_schema='public' and (table_name in ('orkto_workspaces','orkto_workspace_members') or table_name like '%pulso%' or table_name like '%tariff%' or table_name like '%subscription%')),
'workspace',(select to_jsonb(w)-array['settings'] from public.orkto_workspaces w where id='326864da-7e92-4cb6-a968-9a8411f312a8')
) as readiness;

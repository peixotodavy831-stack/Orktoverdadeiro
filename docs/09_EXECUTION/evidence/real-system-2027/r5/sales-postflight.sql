select jsonb_build_object(
 'migrationRecorded',exists(select 1 from supabase_migrations.schema_migrations where version='20261114151736'),
 'migrationCount',(select count(*) from supabase_migrations.schema_migrations),
 'functionExists',to_regprocedure('public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)') is not null,
 'anonExecute',has_function_privilege('anon','public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)','EXECUTE'),
 'authenticatedExecute',has_function_privilege('authenticated','public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)','EXECUTE'),
 'serviceExecute',has_function_privilege('service_role','public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)','EXECUTE'),
 'sourceMd5',(select md5(replace(prosrc,E'\r','')) from pg_proc where oid='public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)'::regprocedure)
) as verification;

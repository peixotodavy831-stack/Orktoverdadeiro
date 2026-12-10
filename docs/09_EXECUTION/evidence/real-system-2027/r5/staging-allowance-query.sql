select jsonb_build_object(
'subscription',(select jsonb_agg(jsonb_build_object('plan_key',plan_key,'status',status,'trial_ends_at',trial_ends_at,'current_period_end',current_period_end,'billing_pending',billing_pending)) from public.orkto_workspace_subscriptions where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8'),
'pulso_policy',(select to_jsonb(p)-array['approved_by','reason'] from public.orkto_pulso_policies p where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8'),
'ledger_summary',(select jsonb_agg(to_jsonb(x)) from (select period_start,state,count(*) count,sum(reserved_milli) total_milli from public.orkto_pulso_ledger where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8' group by period_start,state) x),
'gemini_tariff',(select jsonb_agg(to_jsonb(t)-'approved_by') from public.orkto_model_tariffs t where provider='gemini'),
'migration',(select jsonb_agg(to_jsonb(m)) from supabase_migrations.schema_migrations m where version='20261113143102')
) as config;

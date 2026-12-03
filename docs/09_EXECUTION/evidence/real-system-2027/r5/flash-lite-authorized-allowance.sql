begin;
do $grant$
declare p public.orkto_pulso_policies%rowtype; w public.orkto_workspaces%rowtype; used_milli bigint;
begin
 if exists(select 1 from public.orkto_audit_log where trace_id='wia-flash-lite-test-20261113-v5') then return; end if;
 select * into w from public.orkto_workspaces where id='326864da-7e92-4cb6-a968-9a8411f312a8' for update;
 select * into p from public.orkto_pulso_policies where workspace_id=w.id for update;
 if w.name<>'peixotodavy831' or p.workspace_id is null or p.version<>4 or p.allowance_milli<>3000 or p.expires_at<=now() then raise exception 'TEST_BASELINE_CHANGED'; end if;
 select coalesce(sum(reserved_milli),0) into used_milli from public.orkto_pulso_ledger where workspace_id=w.id and period_start=date_trunc('month',now())::date and state in ('reserved','consumed','unknown');
 if used_milli<>3000 then raise exception 'USED_ALLOWANCE_CHANGED'; end if;
 if exists(select 1 from public.orkto_model_tariffs where provider='gemini' and model='gemini-3.5-flash-lite') then raise exception 'TARIFF_ALREADY_EXISTS'; end if;
 update public.orkto_pulso_policies set version=5,allowance_milli=23000,approved_at=now(),approved_by=w.owner_user_id,
 reason='Owner explicitly authorized 20 additional test Pulsos for Gemini 3.5 Flash-Lite; 1 assisted validation and 19 owner tests; staging only; original expiration preserved'
 where workspace_id=w.id;
 insert into public.orkto_model_tariffs(provider,model,version,input_microusd_per_million,output_microusd_per_million,cached_microusd_per_million,effective_from,effective_until,approved_by)
 values('gemini','gemini-3.5-flash-lite',1,0,0,0,now(),p.expires_at,w.owner_user_id);
 insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
 values(w.owner_user_id,w.id,'wia.staging_test.flash_lite_enabled','system','staging-maintenance','wia-flash-lite-test-20261113-v5',
 jsonb_build_object('authorization','owner_explicit_20_pulsos_2026-11-13','added_milli',20000,'old_allowance_milli',p.allowance_milli,'new_allowance_milli',23000,'remaining_milli',20000,'expires_at_unchanged',p.expires_at,'prior_ledger_preserved',true,'tariff_model','gemini-3.5-flash-lite','tariff_version',1,'tariff_basis','internal_free_tier_estimate_not_cash_receipt','paid_plan_activated',false));
end $grant$;
select version,allowance_milli,expires_at from public.orkto_pulso_policies where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8';
commit;

begin;
do $renew$
declare
 w public.orkto_workspaces%rowtype;
 s public.orkto_workspace_subscriptions%rowtype;
 p public.orkto_pulso_policies%rowtype;
 until_at timestamptz := now()+interval '24 hours';
 used_milli bigint;
begin
 if exists(select 1 from public.orkto_audit_log where trace_id='wia-staging-renew-20261113-v3') then return; end if;
 select * into w from public.orkto_workspaces where id='326864da-7e92-4cb6-a968-9a8411f312a8' for update;
 if w.id is null or w.name<>'peixotodavy831' then raise exception 'WORKSPACE_MISMATCH'; end if;
 select * into s from public.orkto_workspace_subscriptions where workspace_id=w.id for update;
 select * into p from public.orkto_pulso_policies where workspace_id=w.id for update;
 if s.id is null or s.status<>'trial' or p.version<>2 or p.allowance_milli<>2000 then raise exception 'TEST_BASELINE_CHANGED'; end if;
 select coalesce(sum(reserved_milli),0) into used_milli from public.orkto_pulso_ledger
  where workspace_id=w.id and period_start=date_trunc('month',now())::date and state in ('reserved','consumed','unknown');
 if used_milli<>1000 then raise exception 'REMAINING_TEST_ALLOWANCE_CHANGED'; end if;
 if exists(select 1 from public.orkto_model_tariffs where provider='gemini' and model='gemini-3.8-flash' and version=3) then raise exception 'TARIFF_VERSION_CONFLICT'; end if;
 update public.orkto_workspace_subscriptions set trial_ends_at=until_at,updated_at=now() where id=s.id;
 update public.orkto_pulso_policies set version=3,approved_at=now(),approved_by=w.owner_user_id,expires_at=until_at,
  reason='Owner authorized renewal of existing remaining 1 Pulso for 24h; no allowance increase; staging only 2026-11-13'
  where workspace_id=w.id;
 insert into public.orkto_model_tariffs(provider,model,version,input_microusd_per_million,output_microusd_per_million,cached_microusd_per_million,effective_from,effective_until,approved_by)
  values('gemini','gemini-3.8-flash',3,0,0,0,now(),until_at,w.owner_user_id);
 insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
  values(w.owner_user_id,w.id,'wia.staging_test.renewed','system','staging-maintenance','wia-staging-renew-20261113-v3',
    jsonb_build_object('authorization','owner_explicit_2026-11-13','old_trial_ends_at',s.trial_ends_at,'new_expires_at',until_at,
     'allowance_milli_unchanged',p.allowance_milli,'remaining_milli',p.allowance_milli-used_milli,'prior_ledger_preserved',true,
     'tariff_version',3,'tariff_basis','internal_free_tier_estimate_not_cash_receipt','paid_plan_activated',false));
end $renew$;
select jsonb_build_object('trial_ends_at',s.trial_ends_at,'status',s.status,'policy_version',p.version,
 'allowance_milli',p.allowance_milli,'expires_at',p.expires_at,'ledger_untouched',true) as renewed
from public.orkto_workspace_subscriptions s join public.orkto_pulso_policies p using(workspace_id)
where s.workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8';
commit;

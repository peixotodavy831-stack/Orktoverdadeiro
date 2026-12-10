begin;
do $grant$
declare p public.orkto_pulso_policies%rowtype; w public.orkto_workspaces%rowtype; used_milli bigint;
begin
 if exists(select 1 from public.orkto_audit_log where trace_id='wia-staging-extra-test-20261113-v4') then return; end if;
 select * into w from public.orkto_workspaces where id='326864da-7e92-4cb6-a968-9a8411f312a8' for update;
 select * into p from public.orkto_pulso_policies where workspace_id=w.id for update;
 if w.name<>'peixotodavy831' or p.workspace_id is null or p.version<>3 or p.allowance_milli<>2000 or p.expires_at<=now() then raise exception 'TEST_BASELINE_CHANGED'; end if;
 select coalesce(sum(reserved_milli),0) into used_milli from public.orkto_pulso_ledger where workspace_id=w.id and period_start=date_trunc('month',now())::date and state in ('reserved','consumed','unknown');
 if used_milli<>2000 then raise exception 'USED_ALLOWANCE_CHANGED'; end if;
 update public.orkto_pulso_policies set version=4,allowance_milli=3000,approved_at=now(),approved_by=w.owner_user_id,
 reason='Owner explicitly authorized exactly 1 additional Pulso after provider timeout; staging only; original expiration preserved'
 where workspace_id=w.id;
 insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
 values(w.owner_user_id,w.id,'wia.staging_test.allowance_added','system','staging-maintenance','wia-staging-extra-test-20261113-v4',
 jsonb_build_object('authorization','owner_explicit_2026-11-13','added_milli',1000,'old_allowance_milli',p.allowance_milli,'new_allowance_milli',3000,'remaining_milli',1000,'expires_at_unchanged',p.expires_at,'prior_ledger_preserved',true,'paid_plan_activated',false));
end $grant$;
select version,allowance_milli,expires_at from public.orkto_pulso_policies where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8';
commit;

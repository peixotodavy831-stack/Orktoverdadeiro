-- Run, usage, tools, action, audit, replay and Pulso commit in one transaction.
-- Only the trusted Edge runtime may call this function.
create or replace function public.orkto_wia_finish_request(
 p_actor_user_id uuid,p_workspace_id uuid,p_trace_id uuid,p_agent text,
 p_status text,p_payload jsonb,p_request_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_run public.orkto_wia_runs%rowtype; v_result jsonb; v_ledger public.orkto_pulso_ledger%rowtype; v_report public.orkto_reports%rowtype;
begin
 select * into v_run from public.orkto_wia_runs
 where workspace_id=p_workspace_id and trace_id=p_trace_id::text for update;
 if v_run.id is null or v_run.request_fingerprint is null then
  raise exception 'ORKTO_NOT_FOUND' using errcode='P0001';
 end if;
 -- Re-check membership/actor even on replay using the existing governed function.
 v_result:=public.orkto_wia_complete_command(p_actor_user_id,p_workspace_id,p_trace_id,p_agent,p_status,p_payload,p_request_id);
 if v_result->>'result'='REPLAY' then
  if v_run.runtime_response is distinct from p_payload then
   raise exception 'ORKTO_IDEMPOTENCY_CONFLICT' using errcode='P0001';
  end if;
  return v_result;
 end if;
 if p_status='succeeded' and p_payload ? 'reportSnapshot' then
  select * into v_report from public.orkto_reports
    where workspace_id=p_workspace_id and id=(p_payload#>>'{reportSnapshot,id}')::uuid for update;
  if v_report.id is null or v_report.interpretation is not null
    or v_report.version is distinct from (p_payload#>>'{reportSnapshot,version}')::integer
    or v_report.metrics is distinct from p_payload#>'{reportSnapshot,metrics}'
    or p_agent<>'reporting_agent' or p_payload#>>'{decision,action}'<>'answer' then
    raise exception 'ORKTO_CONFLICT' using errcode='P0001';
  end if;
  update public.orkto_reports set interpretation=p_payload#>>'{decision,messageDraft}',wia_run_id=v_run.id where id=v_report.id;
  insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
    values(p_actor_user_id,p_workspace_id,'report.interpreted','bot','wia',p_trace_id::text,
      jsonb_build_object('run_id',v_run.id,'report_id',v_report.id,'metrics_unchanged',true));
 end if;
 select * into v_ledger from public.orkto_pulso_ledger
 where workspace_id=p_workspace_id and request_key=p_trace_id::text for update;
 if p_status='succeeded' and p_payload->>'path'='model' then
  if v_ledger.id is null or v_ledger.state<>'reserved' then
   raise exception 'ORKTO_PULSO_SETTLEMENT_REQUIRED' using errcode='P0001';
  end if;
  update public.orkto_pulso_ledger set state='consumed',usage=p_payload->'usage',updated_at=now() where id=v_ledger.id;
 elsif p_status='failed' and v_ledger.id is not null then
  if v_ledger.state<>'reserved' then
   raise exception 'ORKTO_PULSO_SETTLEMENT_REQUIRED' using errcode='P0001';
  end if;
  update public.orkto_pulso_ledger set state='unknown',
    usage=jsonb_build_object('status','unknown','errorCategory',p_payload->>'errorCategory'),updated_at=now() where id=v_ledger.id;
 end if;
 update public.orkto_wia_runs set runtime_response=p_payload where id=v_run.id;
 return v_result;
end $$;
revoke all on function public.orkto_wia_finish_request(uuid,uuid,uuid,text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.orkto_wia_finish_request(uuid,uuid,uuid,text,text,jsonb,uuid) to service_role;

-- Recover abandoned requests without repeating a provider call or refunding an unknown outcome.
-- Scoped lazy reconciliation is invoked by the authenticated Edge gateway.
create or replace function public.orkto_wia_reconcile_requests(p_workspace_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare r public.orkto_wia_runs%rowtype; n integer:=0;
begin
 for r in select * from public.orkto_wia_runs where workspace_id=p_workspace_id
   and status='running' and request_fingerprint is not null
   and started_at < now()-interval '10 minutes'
   order by started_at,id limit 50 for update skip locked
 loop
  update public.orkto_pulso_ledger set state='unknown',usage=jsonb_build_object('status','unknown','errorCategory','execution_abandoned'),updated_at=now()
    where workspace_id=r.workspace_id and request_key=r.trace_id and state='reserved';
  update public.orkto_wia_runs set status='failed',error_category='execution_abandoned',completed_at=now(),
    runtime_response=jsonb_build_object('errorCategory','execution_abandoned') where id=r.id;
  insert into public.orkto_wia_events(workspace_id,run_id,actor_user_id,event_type,source,entity_type,entity_ref,idempotency_key,payload)
    values(r.workspace_id,r.id,r.user_id,'wia.run.failed','system','wia_run',r.id::text,'wia-complete:'||r.trace_id,
      jsonb_build_object('error_category','execution_abandoned','recovery','no_provider_retry'));
  if r.user_id is not null then
   insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
     values(r.user_id,r.workspace_id,'wia.run.reconciled','system','wia-reconciler',r.trace_id,
       jsonb_build_object('run_id',r.id,'initial_status','running','final_status','failed','outcome','unknown','retry',false));
  end if;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.orkto_wia_reconcile_requests(uuid) from public,anon,authenticated;
grant execute on function public.orkto_wia_reconcile_requests(uuid) to service_role;

create or replace function public.orkto_wia_claim_request(
  p_actor_user_id uuid,p_workspace_id uuid,p_trace_id uuid,p_agent text,
  p_request_id uuid,p_monthly_limit numeric,p_fingerprint text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb; v_run public.orkto_wia_runs%rowtype;
begin
  if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
  end if;
  -- Serialize admission per actor/workspace; retries do not consume the rate budget.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text||':'||p_actor_user_id::text,0));
  if not exists(select 1 from public.orkto_wia_runs where workspace_id=p_workspace_id and trace_id=p_trace_id::text)
    and (select count(*) from public.orkto_wia_events where workspace_id=p_workspace_id
      and actor_user_id=p_actor_user_id and event_type='wia.run.started'
      and occurred_at>=now()-interval '1 minute')>=30 then
    raise exception 'ORKTO_RATE_LIMITED' using errcode='P0001';
  end if;
  v_result:=public.orkto_wia_start_command(p_actor_user_id,p_workspace_id,p_trace_id,p_agent,p_request_id,p_monthly_limit);
  select * into v_run from public.orkto_wia_runs
    where workspace_id=p_workspace_id and trace_id=p_trace_id::text for update;
  if v_result->>'result'='STARTED' then
    update public.orkto_wia_runs set request_fingerprint=p_fingerprint where id=v_run.id;
  elsif v_run.request_fingerprint is distinct from p_fingerprint then
    raise exception 'ORKTO_IDEMPOTENCY_CONFLICT' using errcode='P0001';
  end if;
  return v_result || jsonb_build_object('runtime_response',v_run.runtime_response);
end $$;


revoke all on function public.orkto_wia_claim_request(uuid,uuid,uuid,text,uuid,numeric,text) from public,anon,authenticated;
grant execute on function public.orkto_wia_claim_request(uuid,uuid,uuid,text,uuid,numeric,text) to service_role;

-- Approval binds to immutable operation content. Revisions require a new action ID.
alter table public.orkto_wia_actions add column approval_expires_at timestamptz;
update public.orkto_wia_actions set approval_expires_at=created_at+interval '24 hours';
alter table public.orkto_wia_actions alter column approval_expires_at set default (now()+interval '24 hours');
alter table public.orkto_wia_actions alter column approval_expires_at set not null;
update public.orkto_approval_tasks set expires_at=created_at+interval '24 hours' where expires_at is null;
alter table public.orkto_approval_tasks alter column expires_at set default (now()+interval '24 hours');
alter table public.orkto_approval_tasks alter column expires_at set not null;
create function public.orkto_guard_approval_content() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='orkto_wia_actions' then
  if (to_jsonb(new)-array['status','approved_by','approved_at','executed_at','result','updated_at'])
    is distinct from (to_jsonb(old)-array['status','approved_by','approved_at','executed_at','result','updated_at']) then
   raise exception 'ORKTO_APPROVAL_CONTENT_IMMUTABLE' using errcode='P0001';
  end if;
 elsif tg_table_name='orkto_reports' then
  if (to_jsonb(new)-array['interpretation','wia_run_id']) is distinct from (to_jsonb(old)-array['interpretation','wia_run_id']) then
   raise exception 'ORKTO_REPORT_SNAPSHOT_IMMUTABLE' using errcode='P0001';
  end if;
 else
  if (to_jsonb(new)-array['status','decided_by','decided_at','decision_reason','updated_at'])
    is distinct from (to_jsonb(old)-array['status','decided_by','decided_at','decision_reason','updated_at']) then
   raise exception 'ORKTO_APPROVAL_CONTENT_IMMUTABLE' using errcode='P0001';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.orkto_guard_approval_content() from public,anon,authenticated;
grant execute on function public.orkto_guard_approval_content() to service_role;
create trigger orkto_wia_action_content_immutable before update on public.orkto_wia_actions
 for each row execute function public.orkto_guard_approval_content();
create trigger orkto_report_snapshot_immutable before update on public.orkto_reports
 for each row execute function public.orkto_guard_approval_content();
create trigger orkto_approval_task_content_immutable before update on public.orkto_approval_tasks
 for each row execute function public.orkto_guard_approval_content();

-- Approval and rejection are workspace-scoped commands. Approval can create only
-- an internal review task. It never sends a message or calls a provider.
create or replace function public.orkto_wia_decide_command(
  p_actor_user_id uuid, p_workspace_id uuid, p_action_id uuid, p_decision text,
  p_request_id uuid, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_action public.orkto_wia_actions%rowtype;
  v_task public.orkto_tasks%rowtype;
  v_title text;
  v_description text;
  v_customer_ref text;
  v_result jsonb;
begin
  if p_actor_user_id is null or p_workspace_id is null or p_action_id is null or p_request_id is null
     or p_decision is null or p_decision not in ('APPROVE','REJECT') or length(coalesce(p_reason,'')) > 500 then
    raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
  end if;
  if not exists (select 1 from public.orkto_workspace_members m
    where m.workspace_id=p_workspace_id and m.user_id=p_actor_user_id and m.status='active'
      and m.role in ('owner','admin','manager')) then
    raise exception 'ORKTO_PERMISSION_DENIED' using errcode='P0001';
  end if;
  select * into v_action from public.orkto_wia_actions
    where workspace_id=p_workspace_id and id=p_action_id for update;
  if v_action.id is null then raise exception 'ORKTO_NOT_FOUND' using errcode='P0001'; end if;
  if (p_decision='APPROVE' and v_action.status='executed')
     or (p_decision='REJECT' and v_action.status='rejected') then
    return jsonb_build_object('result','REPLAY','action',to_jsonb(v_action));
  end if;
  if (p_decision='APPROVE' and v_action.approval_expires_at<=now()) or v_action.status<>'awaiting_approval' or not v_action.requires_approval then
    raise exception 'ORKTO_CONFLICT' using errcode='P0001';
  end if;
  if p_decision='APPROVE' then
    if v_action.action_type in ('send_proposal_followup','prepare_repurchase_followup','prepare_collection_contact') then
      v_title := case v_action.action_type
        when 'send_proposal_followup' then 'Revisar follow-up da proposta'
        when 'prepare_collection_contact' then 'Revisar contato de cobrança preparado pela WIA'
        else 'Revisar contato de recompra' end;
      v_description := coalesce(nullif(btrim(v_action.payload->>'messageDraft'),''),'A mensagem precisa ser redigida antes do envio.');
      v_customer_ref := coalesce(nullif(v_action.payload->>'customerPhone',''),nullif(v_action.payload->>'customerRef',''));
    elsif v_action.action_type='create_task' then
      v_title := btrim(coalesce(v_action.payload->>'title',''));
      v_description := coalesce(v_action.payload->>'description','');
      v_customer_ref := nullif(v_action.payload->>'customerRef','');
      if length(v_title) not between 1 and 180 or length(v_description)>4000 then
        raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
      end if;
    elsif v_action.action_type='request_approval' then
      v_title := 'Revisar ação preparada pela WIA';
      v_description := btrim(coalesce(v_action.payload->>'messageDraft',''));
      if v_description='' then raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001'; end if;
    else
      raise exception 'ORKTO_CONFIGURATION_REQUIRED' using errcode='P0001';
    end if;
    if length(v_description)>4000 or length(coalesce(v_customer_ref,''))>200 then
      raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
    end if;
    insert into public.orkto_tasks
      (workspace_id,customer_ref,title,description,status,source,idempotency_key,created_by)
    values(p_workspace_id,v_customer_ref,v_title,v_description,'open','wia','approved-action:'||p_action_id,p_actor_user_id)
    on conflict(workspace_id,idempotency_key) do nothing returning * into v_task;
    if v_task.id is null then
      select * into v_task from public.orkto_tasks
        where workspace_id=p_workspace_id and idempotency_key='approved-action:'||p_action_id;
    end if;
    if v_task.id is null then raise exception 'ORKTO_CONFLICT' using errcode='P0001'; end if;
    v_result := jsonb_build_object('taskId',v_task.id,'execution','internal_task_created',
      'externalDelivery',case when v_action.action_type='prepare_collection_contact'
        then 'CONFIGURATION_REQUIRED' else 'not_sent_channel_not_configured' end);
    update public.orkto_wia_actions set status='executed',approved_by=p_actor_user_id,
      approved_at=now(),executed_at=now(),result=v_result,updated_at=now()
      where id=p_action_id and workspace_id=p_workspace_id returning * into v_action;
  else
    v_result := jsonb_build_object('rejectionReason',coalesce(p_reason,''));
    update public.orkto_wia_actions set status='rejected',approved_by=p_actor_user_id,
      approved_at=now(),result=v_result,updated_at=now()
      where id=p_action_id and workspace_id=p_workspace_id returning * into v_action;
  end if;
  insert into public.orkto_wia_events
    (workspace_id,actor_user_id,event_type,source,entity_type,entity_ref,idempotency_key,payload)
  values(p_workspace_id,p_actor_user_id,case when p_decision='APPROVE' then 'wia.action.approved_and_executed' else 'wia.action.rejected' end,
    'user','wia_action',p_action_id::text,'core:wia:decision:'||p_action_id,
    jsonb_build_object('request_id',p_request_id,'result',v_result));
  return jsonb_build_object('result',case when p_decision='APPROVE' then 'EXECUTED' else 'REJECTED' end,
    'action',to_jsonb(v_action),'external_delivery',v_result->>'externalDelivery');
end;
$$;

revoke all on function public.orkto_wia_decide_command(uuid,uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.orkto_wia_decide_command(uuid,uuid,uuid,text,uuid,text) to service_role;

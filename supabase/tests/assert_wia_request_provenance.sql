-- Disposable PostgreSQL fixture only. No real user data retained.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('96000000-0000-4000-8000-000000000001','wia-a@example.invalid','{}'),
 ('96000000-0000-4000-8000-000000000002','wia-b@example.invalid','{}');
create function public.wia_fixture_reject_audit() returns trigger language plpgsql as $$
begin
 if current_setting('orkto.test_fail_audit',true)='on' then raise exception 'fixture_audit_unavailable';end if;
 return new;
end $$;
create trigger wia_fixture_reject_audit before insert on public.orkto_audit_log
 for each row execute function public.wia_fixture_reject_audit();

do $$
declare a uuid:='96000000-0000-4000-8000-000000000001';
 b uuid:='96000000-0000-4000-8000-000000000002';
 conversation_id uuid:=gen_random_uuid(); task_id uuid:=gen_random_uuid(); report_id uuid:=gen_random_uuid(); action_id uuid:=gen_random_uuid(); trace uuid:=gen_random_uuid();request uuid:=gen_random_uuid();r jsonb;n int;fn text;
 payload jsonb:='{"contextRefs":[],"path":"model","mode":"live","decision":{"action":"ask_clarification","messageDraft":"Qual contexto?","sourceIds":[],"confidenceSignal":"low","requiresApproval":false,"reasonCode":"needs_context"},"usage":{"provider":"gemini","model":"fixture-only","taskType":"standard","promptTokens":30,"cachedInputTokens":0,"completionTokens":20,"totalTokens":55,"latencyMs":15,"gateway":"supabase-edge-google-direct"},"toolExecutions":[]}';
begin
 foreach fn in array array['public.orkto_wia_claim_request(uuid,uuid,uuid,text,uuid,numeric,text)',
 'public.orkto_wia_finish_request(uuid,uuid,uuid,text,text,jsonb,uuid)'] loop
   if has_function_privilege('anon',fn,'EXECUTE') or has_function_privilege('authenticated',fn,'EXECUTE')
     or not has_function_privilege('service_role',fn,'EXECUTE') then raise exception 'WIA request ACL mismatch';end if;
 end loop;
 r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('a',64));
 if r->>'result'<>'STARTED' then raise exception 'Initial claim failed';end if;
 r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('a',64));
 if r->>'result'<>'REPLAY' or r->>'status'<>'running' then raise exception 'Running replay mismatch';end if;
 begin
   perform public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('b',64));
   raise exception 'Changed request accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_IDEMPOTENCY_CONFLICT' then raise;end if;end;
 begin
   perform public.orkto_wia_finish_request(b,a,trace,'sales_agent','succeeded',payload,request);
   raise exception 'Foreign actor accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_WORKSPACE_ACCESS_DENIED' then raise;end if;end;
 insert into public.orkto_pulso_ledger(workspace_id,period_start,request_key,policy_version,operation_class,reserved_milli,state)
 values(a,date_trunc('month',now())::date,trace::text,1,'normal',1000,'reserved');
 perform set_config('orkto.test_fail_audit','on',true);
 begin
  perform public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
  raise exception 'Audit failure falsely succeeded';
 exception when sqlstate 'P0001' then if sqlerrm<>'fixture_audit_unavailable' then raise;end if;end;
 perform set_config('orkto.test_fail_audit','off',true);
 if (select status from public.orkto_wia_runs where workspace_id=a and trace_id=trace::text)<>'running' then raise exception 'Audit failure did not roll back run';end if;
 if (select state from public.orkto_pulso_ledger where workspace_id=a and request_key=trace::text)<>'reserved' then raise exception 'Audit failure did not roll back Pulso';end if;
 if exists(select 1 from public.orkto_model_usage where workspace_id=a and trace_id=trace::text) then raise exception 'Audit failure retained usage';end if;
 r:=public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
 if (select state from public.orkto_pulso_ledger where workspace_id=a and request_key=trace::text)<>'consumed' then raise exception 'Pulso not committed';end if;
 if r->>'result'<>'COMPLETED' then raise exception 'Completion failed';end if;
 r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('a',64));
 if r->>'status'<>'succeeded' or r->'runtime_response' is distinct from payload then raise exception 'Persisted replay mismatch';end if;
 r:=public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
 if r->>'result'<>'REPLAY' then raise exception 'Completion replay failed';end if;
 begin
  perform public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload||'{"mode":"simulated"}',request);
  raise exception 'Changed completion accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_IDEMPOTENCY_CONFLICT' then raise;end if;end;
 if (select runtime_response from public.orkto_wia_runs where workspace_id=a and trace_id=trace::text) is distinct from payload then raise exception 'Replay overwrote trusted response';end if;
 select count(*) into n from public.orkto_model_usage where workspace_id=a and trace_id=trace::text;
 if n<>1 then raise exception 'Model usage not exactly once';end if;
 select count(*) into n from public.orkto_wia_events where workspace_id=a and event_type='wia.decision.prepared';
 if n<>1 then raise exception 'Decision audit not exactly once';end if;
 trace:=gen_random_uuid();
 perform public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('c',64));
 insert into public.orkto_pulso_ledger(workspace_id,period_start,request_key,policy_version,operation_class,reserved_milli,state)
 values(a,date_trunc('month',now())::date,trace::text,1,'normal',1000,'reserved');
 update public.orkto_wia_runs set started_at=now()-interval '11 minutes' where workspace_id=a and trace_id=trace::text;
 perform set_config('orkto.test_fail_audit','on',true);
 begin
  perform public.orkto_wia_reconcile_requests(a);
  raise exception 'Recovery audit failure falsely succeeded';
 exception when sqlstate 'P0001' then if sqlerrm<>'fixture_audit_unavailable' then raise;end if;end;
 perform set_config('orkto.test_fail_audit','off',true);
 if (select status from public.orkto_wia_runs where workspace_id=a and trace_id=trace::text)<>'running' then raise exception 'Recovery failure changed run';end if;
 if public.orkto_wia_reconcile_requests(a)<>1 then raise exception 'Abandoned run not recovered';end if;
 if public.orkto_wia_reconcile_requests(a)<>0 then raise exception 'Recovery duplicated';end if;
 if (select state from public.orkto_pulso_ledger where workspace_id=a and request_key=trace::text)<>'unknown' then raise exception 'Recovery refunded unknown outcome';end if;
 -- Operation content remains bound to the reviewed action ID.
 insert into public.orkto_wia_actions(id,workspace_id,action_type,payload,status,requires_approval,idempotency_key,created_by)
 values(action_id,a,'create_task','{"title":"Reviewed title"}','awaiting_approval',true,'fixture-reviewed-action',a);
 begin
  update public.orkto_wia_actions set payload='{"title":"Swapped title"}' where id=action_id;
  raise exception 'Approval payload changed';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_APPROVAL_CONTENT_IMMUTABLE' then raise;end if;end;
 perform public.orkto_wia_decide_command(a,a,action_id,'APPROVE',request,'');
 perform public.orkto_wia_decide_command(a,a,action_id,'APPROVE',request,'');
 if (select count(*) from public.orkto_tasks where workspace_id=a and idempotency_key='approved-action:'||action_id)<>1 then raise exception 'Approval duplicated';end if;
 insert into public.orkto_wia_actions(workspace_id,action_type,payload,status,requires_approval,idempotency_key,created_by,approval_expires_at)
 values(a,'create_task','{"title":"Expired title"}','awaiting_approval',true,'fixture-expired-action',a,now()-interval '1 second') returning id into action_id;
 begin
  perform public.orkto_wia_decide_command(a,a,action_id,'APPROVE',request,'');
  raise exception 'Expired approval accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_CONFLICT' then raise;end if;end;
 insert into public.orkto_conversations(id,user_id,workspace_id,contact_name,contact_phone,status,source_channel)
 values(conversation_id,a,a,'Synthetic','5511999900000','active','whatsapp');
 insert into public.orkto_approval_tasks(id,workspace_id,conversation_id,bot_name,proposed_content,reason,policy_applied)
 values(task_id,a,conversation_id,'WIA','Reviewed content','Synthetic','human_review_required');
 if (select expires_at from public.orkto_approval_tasks where id=task_id) is null then raise exception 'Inbox approval has no expiry';end if;
 begin
  update public.orkto_approval_tasks set proposed_content='Swapped content' where id=task_id;
  raise exception 'Inbox proposal changed';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_APPROVAL_CONTENT_IMMUTABLE' then raise;end if;end;
 perform public.orkto_decide_approval_task_command(a,a,'fixture-review-inbox',request,repeat('f',64),task_id,'APPROVE','Reviewed');
 -- A report is saved only against the exact server-read version and metrics.
 insert into public.orkto_reports(id,workspace_id,report_type,period_start,period_end,metrics,created_by)
 values(report_id,a,'DAILY_OPERATIONAL',current_date,current_date,'{"sales":3}',a);
 begin
  update public.orkto_reports set metrics='{"sales":99}' where id=report_id;
  raise exception 'Report snapshot changed in place';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_REPORT_SNAPSHOT_IMMUTABLE' then raise;end if;end;
 trace:=gen_random_uuid();
 perform public.orkto_wia_claim_request(a,a,trace,'reporting_agent',request,20,repeat('d',64));
 insert into public.orkto_pulso_ledger(workspace_id,period_start,request_key,policy_version,operation_class,reserved_milli,state)
 values(a,current_date,trace::text,1,'normal',1000,'reserved');
 payload:=jsonb_set(payload,'{decision,action}','"answer"')||jsonb_build_object('reportSnapshot',jsonb_build_object('id',report_id,'version',1,'metrics','{"sales":2}'::jsonb));
 begin
  perform public.orkto_wia_finish_request(a,a,trace,'reporting_agent','succeeded',payload,request);
  raise exception 'Changed report snapshot accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_CONFLICT' then raise;end if;end;
 if (select status from public.orkto_wia_runs where trace_id=trace::text and workspace_id=a)<>'running' then raise exception 'Report conflict committed run';end if;
 payload:=jsonb_set(payload,'{reportSnapshot,metrics}','{"sales":3}');
 perform public.orkto_wia_finish_request(a,a,trace,'reporting_agent','succeeded',payload,request);
 if (select interpretation from public.orkto_reports where id=report_id) is distinct from payload#>>'{decision,messageDraft}' then raise exception 'Report interpretation not saved';end if;
 if (select metrics from public.orkto_reports where id=report_id)<>'{"sales":3}'::jsonb then raise exception 'Report metrics changed';end if;
 update public.orkto_workspace_members set status='suspended' where workspace_id=a and user_id=a;
 begin
   perform public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,10,repeat('a',64));
   raise exception 'Suspended replay allowed';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_WORKSPACE_ACCESS_DENIED' then raise;end if;end;
end $$;
rollback;

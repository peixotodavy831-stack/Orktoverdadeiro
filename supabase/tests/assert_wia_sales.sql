-- Synthetic fixtures in a disposable local database only; no retained clients/deals.
\ir assert_wia_hardening.sql
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('97000000-0000-4000-8000-000000000001','sale-a@example.invalid','{}'),
 ('97000000-0000-4000-8000-000000000002','sale-b@example.invalid','{}');
create function public.sale_fixture_reject_audit() returns trigger language plpgsql as $$
begin if current_setting('orkto.test_fail_sale_audit',true)='on' then raise exception 'fixture_sale_audit_unavailable';end if;return new;end $$;
create trigger sale_fixture_reject_audit before insert on public.orkto_audit_log for each row execute function public.sale_fixture_reject_audit();
do $$
declare a uuid:='97000000-0000-4000-8000-000000000001';b uuid:='97000000-0000-4000-8000-000000000002';
 run_id uuid;trace uuid;request uuid:=gen_random_uuid();r jsonb;saved jsonb;n integer;second_run uuid;foreign_id uuid;
 payload jsonb:='{"contextRefs":[],"path":"t0","mode":"live","decision":{"action":"answer","messageDraft":"Revise e confirme a negociação.","sourceIds":[],"confidenceSignal":"high","requiresApproval":false,"reasonCode":"sale_confirmation_required"},"salesDraft":{"version":1,"customerName":"João Paulo","product":"ar-condicionado","valueCents":340000,"stage":"negotiation"},"usage":{"provider":"none","model":"t0-deterministic","taskType":"fast","promptTokens":0,"completionTokens":0,"totalTokens":0,"latencyMs":0},"toolExecutions":[]}';
begin
 if has_function_privilege('anon','public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)','EXECUTE')
  or has_function_privilege('authenticated','public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text)','EXECUTE') then raise exception 'Sale RPC browser access';end if;
 trace:=gen_random_uuid();r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,100,repeat('a',64));run_id:=(r->>'wia_run_id')::uuid;
 perform public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
 if exists(select 1 from public.clients where workspace_id=a) or exists(select 1 from public.orkto_deals where workspace_id=a) then raise exception 'Preview wrote business records';end if;
 begin
  perform public.orkto_confirm_wia_sale_command(b,a,'sale-foreign',request,repeat('b',64),run_id,null,'11999999999');raise exception 'Foreign actor accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_WORKSPACE_ACCESS_DENIED' then raise;end if;end;
 begin
  perform public.orkto_confirm_wia_sale_command(b,b,'sale-foreign',request,repeat('b',64),run_id,null,'11999999999');raise exception 'Foreign workspace accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_NOT_FOUND' then raise;end if;end;
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-invalid',request,repeat('b',64),run_id,null,null);raise exception 'Missing phone accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_VALIDATION_FAILED' then raise;end if;end;
 perform set_config('orkto.test_fail_sale_audit','on',true);
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-rollback',request,repeat('b',64),run_id,null,'11999999999');raise exception 'Audit failure falsely succeeded';
 exception when sqlstate 'P0001' then if sqlerrm<>'fixture_sale_audit_unavailable' then raise;end if;end;
 perform set_config('orkto.test_fail_sale_audit','off',true);
 if exists(select 1 from public.clients where workspace_id=a) or exists(select 1 from public.orkto_deals where workspace_id=a)
  or exists(select 1 from public.orkto_wia_events where workspace_id=a and event_type in ('client.created','deal.created','wia.sale.confirmed')) then raise exception 'Partial sale retained on rollback';end if;
 saved:=public.orkto_confirm_wia_sale_command(a,a,'sale-confirm',request,repeat('b',64),run_id,null,'11999999999');
 if saved#>>'{deal,stage}'<>'negotiation' or saved#>>'{deal,value_cents}'<>'340000' or saved->>'clientCreated'<>'true' then raise exception 'Saved facts differ from preview';end if;
 r:=public.orkto_confirm_wia_sale_command(a,a,'sale-retry-new-key',gen_random_uuid(),repeat('b',64),run_id,null,'11999999999');
 if r->>'result'<>'REPLAY' or r#>>'{deal,id}'<>saved#>>'{deal,id}' then raise exception 'Replay differs';end if;
 select count(*) into n from public.clients where workspace_id=a;if n<>1 then raise exception 'Duplicate clients';end if;
 select count(*) into n from public.orkto_deals where workspace_id=a;if n<>1 then raise exception 'Duplicate deals';end if;
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-confirm',request,repeat('c',64),run_id,null,'11888888888');raise exception 'Changed confirmation accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_IDEMPOTENCY_CONFLICT' then raise;end if;end;
 trace:=gen_random_uuid();r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,100,repeat('a',64));second_run:=(r->>'wia_run_id')::uuid;
 perform public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-duplicate-name',request,repeat('d',64),second_run,null,'11888888888');raise exception 'Duplicate name silently created';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_CONFLICT' then raise;end if;end;
 r:=public.orkto_confirm_wia_sale_command(a,a,'sale-existing',request,repeat('e',64),second_run,(saved->>'clientId')::uuid,null);
 if r->>'clientCreated'<>'false' or r#>>'{deal,customer_ref}'<>saved->>'clientId' then raise exception 'Existing customer not reused';end if;
 trace:=gen_random_uuid();r:=public.orkto_wia_claim_request(a,a,trace,'sales_agent',request,100,repeat('a',64));second_run:=(r->>'wia_run_id')::uuid;
 perform public.orkto_wia_finish_request(a,a,trace,'sales_agent','succeeded',payload,request);
 update public.orkto_wia_runs set completed_at=now()-interval '25 hours' where id=second_run;
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-expired',request,repeat('f',64),second_run,(saved->>'clientId')::uuid,null);raise exception 'Expired sale accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_CONFLICT' then raise;end if;end;
 update public.orkto_workspace_members set status='suspended' where workspace_id=a and user_id=a;
 begin
  perform public.orkto_confirm_wia_sale_command(a,a,'sale-confirm',request,repeat('b',64),run_id,null,'11999999999');raise exception 'Suspended actor replay accepted';
 exception when sqlstate 'P0001' then if sqlerrm<>'ORKTO_WORKSPACE_ACCESS_DENIED' then raise;end if;end;
end $$;
rollback;

-- Confirm only a server-prepared sale, with one transaction for client, deal and audit.
-- Existing gateways retain their own membership, tenant and validation checks.
create or replace function public.orkto_confirm_wia_sale_command(
 p_actor_user_id uuid,p_workspace_id uuid,p_idempotency_key text,p_request_id uuid,p_fingerprint text,
 p_run_id uuid,p_customer_id uuid,p_phone text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_run public.orkto_wia_runs%rowtype; v_draft jsonb; v_client public.clients%rowtype;
 v_prior public.orkto_wia_events%rowtype; v_result jsonb; v_created jsonb; v_deal jsonb;
 v_count integer; v_phone text; v_key text; v_name text;
begin
 if p_actor_user_id is null or p_workspace_id is null or p_request_id is null or p_run_id is null
   or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
   or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
   or length(coalesce(p_phone,''))>24 then
  raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
 end if;
 perform 1 from public.orkto_workspace_members m where m.workspace_id=p_workspace_id
  and m.user_id=p_actor_user_id and m.status='active' and m.role in ('owner','admin','manager','member') for share;
 if not found then raise exception 'ORKTO_WORKSPACE_ACCESS_DENIED' using errcode='P0001'; end if;
 select * into v_run from public.orkto_wia_runs
  where id=p_run_id and workspace_id=p_workspace_id and user_id=p_actor_user_id for update;
 if v_run.id is null then raise exception 'ORKTO_NOT_FOUND' using errcode='P0001'; end if;
 v_key:='wia-sale:'||p_run_id;
 select * into v_prior from public.orkto_wia_events where workspace_id=p_workspace_id and idempotency_key=v_key;
 if v_prior.id is not null then
  if v_prior.actor_user_id is distinct from p_actor_user_id or v_prior.payload->>'fingerprint' is distinct from p_fingerprint then
   raise exception 'ORKTO_IDEMPOTENCY_CONFLICT' using errcode='P0001';
  end if;
  return v_prior.payload->'result'||jsonb_build_object('result','REPLAY');
 end if;
 v_draft:=v_run.runtime_response->'salesDraft';
 if v_run.status<>'succeeded' or v_run.completed_at<now()-interval '24 hours'
  or v_run.runtime_response#>>'{decision,reasonCode}'<>'sale_confirmation_required'
  or jsonb_typeof(v_draft) is distinct from 'object' or v_draft->>'version'<>'1'
  or v_draft->>'stage'<>'negotiation'
  or length(btrim(coalesce(v_draft->>'customerName',''))) not between 2 and 200
  or length(btrim(coalesce(v_draft->>'product',''))) not between 2 and 180
  or jsonb_typeof(v_draft->'valueCents') is distinct from 'number'
  or (v_draft->>'valueCents')::numeric not between 1 and 10000000000
  or (v_draft->>'valueCents')::numeric<>trunc((v_draft->>'valueCents')::numeric) then
   raise exception 'ORKTO_CONFLICT' using errcode='P0001';
 end if;
 v_name:=translate(lower(btrim(v_draft->>'customerName')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc');
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text||':wia-sale-name:'||v_name,0));
 if p_customer_id is not null then
  select * into v_client from public.clients where workspace_id=p_workspace_id and id=p_customer_id and archived_at is null for share;
  if v_client.id is null then raise exception 'ORKTO_NOT_FOUND' using errcode='P0001'; end if;
  if translate(lower(btrim(v_client.name)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')<>v_name then
   raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
  end if;
 else
  v_phone:=regexp_replace(coalesce(p_phone,''),'\D','','g');
  if length(v_phone) not between 8 and 15 then raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001'; end if;
  -- Two different chat runs for one new phone must not create duplicate clients.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text||':wia-sale-client:'||v_phone,0));
  select count(*) into v_count from public.clients where workspace_id=p_workspace_id and archived_at is null
   and regexp_replace(phone,'\D','','g')=v_phone;
  if v_count>1 then raise exception 'ORKTO_CONFLICT' using errcode='P0001'; end if;
  if v_count=1 then
   select * into v_client from public.clients where workspace_id=p_workspace_id and archived_at is null
    and regexp_replace(phone,'\D','','g')=v_phone for share;
   if translate(lower(btrim(v_client.name)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')<>v_name then
    raise exception 'ORKTO_CONFLICT' using errcode='P0001';
   end if;
  else
   -- Existing names must be explicitly selected; do not guess or create a duplicate.
   perform 1 from public.clients where workspace_id=p_workspace_id and archived_at is null
    and translate(lower(btrim(name)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')=v_name;
   if found then raise exception 'ORKTO_CONFLICT' using errcode='P0001'; end if;
   v_created:=public.orkto_create_client_command(p_actor_user_id,p_workspace_id,p_run_id||':client',p_request_id,p_fingerprint,
    v_draft->>'customerName',v_phone,null,v_draft->>'product',null);
   select * into v_client from public.clients where workspace_id=p_workspace_id and id=(v_created#>>'{client,id}')::uuid;
  end if;
 end if;
 v_deal:=public.orkto_deal_command(p_actor_user_id,p_workspace_id,'CREATE_DEAL',null,p_run_id||':deal',p_request_id,p_fingerprint,
  jsonb_build_object('title',v_draft->>'product','description','Negociação registrada pela WIA após confirmação explícita.',
   'customer_ref',v_client.id::text,'stage','negotiation','value_cents',v_draft->'valueCents','source','wia'));
 v_result:=jsonb_build_object('result','CREATED','deal',v_deal->'deal','clientId',v_client.id,'clientCreated',v_created is not null);
 insert into public.orkto_wia_events(workspace_id,run_id,actor_user_id,event_type,source,entity_type,entity_ref,idempotency_key,payload)
 values(p_workspace_id,p_run_id,p_actor_user_id,'wia.sale.confirmed','user','deal',v_deal#>>'{deal,id}',v_key,
  jsonb_build_object('request_id',p_request_id,'fingerprint',p_fingerprint,'result',v_result));
 insert into public.orkto_audit_log(user_id,workspace_id,event_type,actor_type,actor_id,trace_id,event_data)
 values(p_actor_user_id,p_workspace_id,'wia.sale.confirmed','human',p_actor_user_id::text,v_run.trace_id,
  jsonb_build_object('run_id',p_run_id,'deal_id',v_deal#>>'{deal,id}','client_id',v_client.id,'request_id',p_request_id));
 return v_result;
end $$;
revoke all on function public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.orkto_confirm_wia_sale_command(uuid,uuid,text,uuid,text,uuid,uuid,text) to service_role;


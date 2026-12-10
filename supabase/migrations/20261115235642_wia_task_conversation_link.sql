-- Keep approved WhatsApp review tasks connected to the exact tenant conversation.
-- Older approved actions are backfilled only when their persisted message proves the link.
update public.orkto_tasks task
set conversation_id = conversation.id
from public.orkto_wia_actions action,
     public.orkto_conversations conversation,
     public.orkto_messages message
where task.workspace_id = action.workspace_id
  and task.idempotency_key = 'approved-action:' || action.id::text
  and task.conversation_id is null
  and action.action_type = 'request_approval'
  and action.status = 'executed'
  and action.payload->>'channel' = 'whatsapp'
  and coalesce(action.payload->>'conversationId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and coalesce(action.payload->>'incomingMessageId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and conversation.id = case
    when (action.payload->>'conversationId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (action.payload->>'conversationId')::uuid
    else null end
  and conversation.workspace_id = action.workspace_id
  and message.id = case
    when (action.payload->>'incomingMessageId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (action.payload->>'incomingMessageId')::uuid
    else null end
  and message.conversation_id = conversation.id
  and message.workspace_id = conversation.workspace_id
  and message.direction = 'incoming'
  and message.message_type = 'text';

-- Backfill the previous WIA prepare path, which persisted tenant-scoped
-- conversation/message sourceIds but did not copy WhatsApp metadata to payload.
update public.orkto_tasks task
set conversation_id = conversation.id
from public.orkto_wia_actions action,
     public.orkto_conversations conversation,
     public.orkto_messages message
where task.workspace_id = action.workspace_id
  and task.idempotency_key = 'approved-action:' || action.id::text
  and task.conversation_id is null
  and action.action_type = 'request_approval'
  and action.status = 'executed'
  and action.rationale = 'deterministic_whatsapp_reply_review'
  and conversation.workspace_id = action.workspace_id
  and message.conversation_id = conversation.id
  and message.workspace_id = conversation.workspace_id
  and message.direction = 'incoming'
  and message.message_type = 'text'
  and exists (
    select 1
    from jsonb_array_elements_text(
      case when jsonb_typeof(action.payload->'sourceIds')='array'
        then action.payload->'sourceIds' else '[]'::jsonb end
    ) as ref(source_id)
    where ref.source_id = 'conversation:' || conversation.id::text
  )
  and exists (
    select 1
    from jsonb_array_elements_text(
      case when jsonb_typeof(action.payload->'sourceIds')='array'
        then action.payload->'sourceIds' else '[]'::jsonb end
    ) as ref(source_id)
    where ref.source_id = 'message:' || message.id::text
  );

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
  v_conversation_id uuid;
  v_conversation_ref text;
  v_message_ref text;
  v_received_at timestamptz;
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
      v_title := case when v_action.payload->>'channel'='whatsapp'
        or v_action.rationale='deterministic_whatsapp_reply_review'
        then 'Revisar resposta do WhatsApp' else 'Revisar ação preparada pela WIA' end;
      v_description := btrim(coalesce(v_action.payload->>'messageDraft',''));
      if v_description='' then raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001'; end if;

      -- The webhook action carries explicit IDs. The existing deterministic WIA
      -- review path uses persisted sourceIds; both must resolve to one inbound
      -- text message in this workspace before a task can be linked.
      if v_action.payload->>'channel'='whatsapp'
         or v_action.rationale='deterministic_whatsapp_reply_review' then
        v_conversation_ref := nullif(v_action.payload->>'conversationId','');
        v_message_ref := nullif(v_action.payload->>'incomingMessageId','');
        if v_action.payload->>'channel'='whatsapp' then
          if v_conversation_ref is null or v_message_ref is null then
            raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
          end if;
        else
          select substring(ref.source_id from '^conversation:([0-9a-fA-F-]{36})$')
            into v_conversation_ref
            from jsonb_array_elements_text(
              case when jsonb_typeof(v_action.payload->'sourceIds')='array'
                then v_action.payload->'sourceIds' else '[]'::jsonb end
            ) as ref(source_id)
            where ref.source_id ~* '^conversation:[0-9a-f-]{36}$'
            order by ref.source_id limit 1;
          select substring(ref.source_id from '^message:([0-9a-fA-F-]{36})$')
            into v_message_ref
            from jsonb_array_elements_text(
              case when jsonb_typeof(v_action.payload->'sourceIds')='array'
                then v_action.payload->'sourceIds' else '[]'::jsonb end
            ) as ref(source_id)
            where ref.source_id ~* '^message:[0-9a-f-]{36}$'
            order by ref.source_id limit 1;
        end if;
        if coalesce(v_conversation_ref,'') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           or coalesce(v_message_ref,'') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
        end if;
        v_conversation_id := v_conversation_ref::uuid;
        select message.sent_at into v_received_at
        from public.orkto_conversations conversation
        join public.orkto_messages message
          on message.conversation_id=conversation.id
         and message.workspace_id=conversation.workspace_id
        where conversation.id=v_conversation_id
          and conversation.workspace_id=p_workspace_id
          and message.id=v_message_ref::uuid
          and message.direction='incoming'
          and message.message_type='text';
        if not found then raise exception 'ORKTO_NOT_FOUND' using errcode='P0001'; end if;
        if v_received_at>now()
           or v_received_at+interval '24 hours'<=now() then
          raise exception 'ORKTO_CONFLICT' using errcode='P0001';
        end if;
      end if;
    else
      raise exception 'ORKTO_CONFIGURATION_REQUIRED' using errcode='P0001';
    end if;
    if length(v_description)>4000 or length(coalesce(v_customer_ref,''))>200 then
      raise exception 'ORKTO_VALIDATION_FAILED' using errcode='P0001';
    end if;
    insert into public.orkto_tasks
      (workspace_id,customer_ref,conversation_id,title,description,status,source,idempotency_key,created_by)
    values(p_workspace_id,v_customer_ref,v_conversation_id,v_title,v_description,'open','wia','approved-action:'||p_action_id,p_actor_user_id)
    on conflict(workspace_id,idempotency_key) do nothing returning * into v_task;
    if v_task.id is null then
      select * into v_task from public.orkto_tasks
        where workspace_id=p_workspace_id and idempotency_key='approved-action:'||p_action_id;
    end if;
    if v_task.id is null then raise exception 'ORKTO_CONFLICT' using errcode='P0001'; end if;
    if v_conversation_id is not null then
      if v_task.conversation_id is null then
        update public.orkto_tasks set conversation_id=v_conversation_id,updated_at=now()
          where id=v_task.id and workspace_id=p_workspace_id and conversation_id is null
          returning * into v_task;
        if v_task.id is null then
          select * into v_task from public.orkto_tasks where idempotency_key='approved-action:'||p_action_id
            and workspace_id=p_workspace_id;
        end if;
      end if;
      if v_task.conversation_id is distinct from v_conversation_id then
        raise exception 'ORKTO_CONFLICT' using errcode='P0001';
      end if;
    end if;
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

with r as (select * from public.orkto_wia_runs where workspace_id='326864da-7e92-4cb6-a968-9a8411f312a8' and trace_id='bd475f00-43b7-4ec9-83e7-afd26cc59219')
select jsonb_build_object(
 'trace_id',r.trace_id,'status',r.status,'error_category',r.error_category,'duration_ms',round(extract(epoch from r.completed_at-r.started_at)*1000),
 'selected_model',r.runtime_response#>>'{usage,selectedModel}','actual_model',r.runtime_response#>>'{usage,actualModel}',
 'provider_latency_ms',r.runtime_response#>'{usage,latencyMs}','usage',(select jsonb_agg(jsonb_build_object('provider',u.provider,'model',u.model,'mode',u.mode,'total_tokens',u.total_tokens)) from public.orkto_model_usage u where u.workspace_id=r.workspace_id and u.trace_id=r.trace_id),
 'usage_count',(select count(*) from public.orkto_model_usage where workspace_id=r.workspace_id and trace_id=r.trace_id),
 'audit_count',(select count(*) from public.orkto_audit_log where workspace_id=r.workspace_id and trace_id=r.trace_id and event_type='wia.decision.proposed'),
 'decision_event_count',(select count(*) from public.orkto_wia_events where workspace_id=r.workspace_id and run_id=r.id and event_type='wia.decision.prepared'),
 'chat_roles',(select jsonb_agg(role order by role) from public.orkto_wia_chat_messages where workspace_id=r.workspace_id and run_id=r.id),
 'assistant_matches_committed_response',(select bool_and(content=r.runtime_response#>>'{decision,messageDraft}') from public.orkto_wia_chat_messages where workspace_id=r.workspace_id and run_id=r.id and role='assistant'),
 'ledger',(select jsonb_build_object('state',state,'reserved_milli',reserved_milli) from public.orkto_pulso_ledger where workspace_id=r.workspace_id and request_key=r.trace_id),
 'remaining_milli',(select p.allowance_milli-coalesce((select sum(l.reserved_milli) from public.orkto_pulso_ledger l where l.workspace_id=p.workspace_id and l.period_start=date_trunc('month',now())::date and l.state in ('reserved','consumed','unknown')),0) from public.orkto_pulso_policies p where p.workspace_id=r.workspace_id),
 'expires_at',(select expires_at from public.orkto_pulso_policies where workspace_id=r.workspace_id)
) as evidence from r;

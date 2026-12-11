begin;
create or replace function public.workspace_meter(p_message text,p_proof text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m jsonb;secret text;b workspace_board_policy;o workspace_org_policy;r workspace_model_runs;amount bigint;used bigint;daily numeric;role_cap numeric;call_cap numeric;cutoff timestamptz=date_trunc('day',now());orgid uuid;
begin
 select value into secret from vibe_private.runtime_secret where id=true;
 if secret is null or p_proof is distinct from encode(extensions.hmac(p_message,secret,'sha256'),'hex') then raise exception 'Trusted model service signature required';end if;
 m=p_message::jsonb;if (m->>'userId')::uuid is distinct from auth.uid() then raise exception 'Actor mismatch';end if;
 if not public.is_board_member((m->>'boardId')::uuid) then raise exception 'Board membership required';end if;
 if m->>'op'='reserve' then
  select * into b from workspace_board_policy where board_id=(m->>'boardId')::uuid;orgid=b.org_id;if orgid is not null then perform pg_advisory_xact_lock(hashtextextended(orgid::text,0));end if;perform pg_advisory_xact_lock(hashtextextended(m->>'boardId',0));
  select * into o from workspace_org_policy where org_id=orgid;
  if m->>'policyRevision' is distinct from md5(coalesce(b.policy,'{}')::text||coalesce(o.policy,'{}')::text) then raise exception 'Policy changed; retry with the current policy';end if;
  amount=(m->>'reservedMicrousd')::bigint;if amount<0 or amount>1000000000000 then raise exception 'Invalid reservation';end if;
  daily=least(nullif((b.policy#>>'{budgets,daily}')::numeric,0),nullif((o.policy#>>'{budgets,daily}')::numeric,0));role_cap=least(nullif((b.policy#>>'{budgets,perRole}')::numeric,0),nullif((o.policy#>>'{budgets,perRole}')::numeric,0));call_cap=least(nullif((b.policy#>>'{budgets,perCall}')::numeric,0),nullif((o.policy#>>'{budgets,perCall}')::numeric,0));
  if daily is not null and exists(select 1 from workspace_model_runs where board_id=(m->>'boardId')::uuid and created_at>=cutoff and actual_microusd is null and reserved_microusd is null) then raise exception 'Daily budget cannot treat unpriced prior calls as free';end if;
  if role_cap is not null and exists(select 1 from workspace_model_runs where board_id=(m->>'boardId')::uuid and task=m->>'task' and created_at>=cutoff and actual_microusd is null and reserved_microusd is null) then raise exception 'Role budget has unpriced prior calls';end if;
  if o.policy#>>'{budgets,daily}' is not null and exists(select 1 from workspace_model_runs where org_id=orgid and created_at>=cutoff and actual_microusd is null and reserved_microusd is null) then raise exception 'Organization budget has unpriced prior calls';end if;
  if o.policy#>>'{budgets,perRole}' is not null and exists(select 1 from workspace_model_runs where org_id=orgid and task=m->>'task' and created_at>=cutoff and actual_microusd is null and reserved_microusd is null) then raise exception 'Organization role budget has unpriced prior calls';end if;
  if (daily is not null or role_cap is not null or call_cap is not null) and amount is null then raise exception 'Unknown price cannot pass a hard budget';end if;
  if call_cap is not null and amount>floor(call_cap*1000000) then raise exception 'Per-call budget exceeded';end if;
  if daily is not null then select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) into used from workspace_model_runs where board_id=(m->>'boardId')::uuid and created_at>=cutoff;if used+amount>floor(daily*1000000) then raise exception 'Board daily budget exceeded';end if;end if;
  if role_cap is not null then select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) into used from workspace_model_runs where board_id=(m->>'boardId')::uuid and task=m->>'task' and created_at>=cutoff;if used+amount>floor(role_cap*1000000) then raise exception 'Role daily budget exceeded';end if;end if;
  if orgid is not null and o.policy#>>'{budgets,daily}' is not null then select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) into used from workspace_model_runs where org_id=orgid and created_at>=cutoff;if used+amount>floor((o.policy#>>'{budgets,daily}')::numeric*1000000) then raise exception 'Organization daily budget exceeded';end if;end if;
  if orgid is not null and o.policy#>>'{budgets,perRole}' is not null then select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) into used from workspace_model_runs where org_id=orgid and task=m->>'task' and created_at>=cutoff;if used+amount>floor((o.policy#>>'{budgets,perRole}')::numeric*1000000) then raise exception 'Organization role budget exceeded';end if;end if;
  insert into workspace_model_runs(id,board_id,org_id,actor_id,task,provider,model,reserved_microusd,object_ids,routing) values((m->>'runId')::uuid,(m->>'boardId')::uuid,orgid,auth.uid(),left(m->>'task',80),left(m->>'provider',100),left(m->>'model',200),amount,coalesce(m->'objectIds','[]'),coalesce(m->'routing','{}')) returning * into r;
 elsif m->>'op'='finish' then
  select * into r from workspace_model_runs where id=(m->>'runId')::uuid and actor_id=auth.uid() and board_id=(m->>'boardId')::uuid for update;if r.id is null or r.status<>'reserved' then raise exception 'Reservation unavailable';end if;
  amount=(m->>'actualMicrousd')::bigint;if amount<0 then raise exception 'Invalid measured cost';end if;
  update workspace_model_runs set status=m->>'status',actual_microusd=amount,usage=m->'usage',latency_ms=(m->>'latencyMs')::integer,error_code=left(m->>'errorCode',100),finished_at=now() where id=r.id returning * into r;
 else raise exception 'Unsupported meter operation';end if;
 insert into workspace_audit(board_id,actor_id,action,target,source,detail) values(r.board_id,auth.uid(),'model.'||(m->>'op'),r.id::text,'database',jsonb_build_object('provider',r.provider,'model',r.model,'object_ids',r.object_ids,'status',r.status));return to_jsonb(r);
end $$;
commit;

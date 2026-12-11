begin;
create schema if not exists vibe_private;
revoke all on schema vibe_private from public,anon,authenticated;
create table vibe_private.runtime_secret(id boolean primary key default true check(id),value text not null);
revoke all on vibe_private.runtime_secret from public,anon,authenticated;
create table public.workspace_orgs(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 100),owner_id uuid not null references public.profiles(id),created_at timestamptz not null default now());
create table public.workspace_org_members(org_id uuid not null references public.workspace_orgs(id) on delete cascade,user_id uuid not null references public.profiles(id),role text not null check(role in ('owner','admin','member')),primary key(org_id,user_id));
create table public.workspace_org_policy(org_id uuid primary key references public.workspace_orgs(id) on delete cascade,policy jsonb not null default '{}',updated_at timestamptz not null default now());
create table public.workspace_board_policy(board_id uuid primary key references public.boards(id) on delete cascade,org_id uuid references public.workspace_orgs(id),policy jsonb not null default '{}',updated_at timestamptz not null default now());
create table public.workspace_model_runs(id uuid primary key,board_id uuid not null,org_id uuid,actor_id uuid not null,task text not null,provider text not null,model text not null,reserved_microusd bigint,actual_microusd bigint,usage jsonb,status text not null default 'reserved' check(status in ('reserved','completed','failed','unknown')),object_ids jsonb not null default '[]',routing jsonb not null default '{}',latency_ms integer,error_code text,created_at timestamptz not null default now(),finished_at timestamptz);
create index model_runs_board_date on public.workspace_model_runs(board_id,created_at);
create index model_runs_org_date on public.workspace_model_runs(org_id,created_at);
create table public.workspace_model_feedback(id uuid primary key default gen_random_uuid(),run_id uuid not null references public.workspace_model_runs(id),board_id uuid not null,actor_id uuid not null references public.profiles(id),outcome text not null check(outcome in ('accepted','rejected','edited')),example jsonb not null default '{}',created_at timestamptz not null default now(),unique(run_id,actor_id,outcome));
create function public.workspace_org_member(p_org uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from workspace_org_members where org_id=p_org and user_id=auth.uid())$$;
create function public.workspace_org_admin(p_org uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from workspace_org_members where org_id=p_org and user_id=auth.uid() and role in ('owner','admin'))$$;
alter table public.workspace_orgs enable row level security;alter table public.workspace_org_members enable row level security;alter table public.workspace_org_policy enable row level security;alter table public.workspace_board_policy enable row level security;alter table public.workspace_model_runs enable row level security;alter table public.workspace_model_feedback enable row level security;
create policy org_read on public.workspace_orgs for select to authenticated using(public.workspace_org_member(id));
create policy org_members_read on public.workspace_org_members for select to authenticated using(public.workspace_org_member(org_id));
create policy org_policy_read on public.workspace_org_policy for select to authenticated using(public.workspace_org_member(org_id));
create policy board_policy_read on public.workspace_board_policy for select to authenticated using(public.is_board_member(board_id));
create policy model_runs_read on public.workspace_model_runs for select to authenticated using(public.is_board_member(board_id) or public.workspace_org_admin(org_id));
create policy model_feedback_read on public.workspace_model_feedback for select to authenticated using(public.is_board_member(board_id));
create policy model_feedback_append on public.workspace_model_feedback for insert to authenticated with check(actor_id=auth.uid() and public.can_edit_board(board_id) and exists(select 1 from workspace_model_runs r where r.id=run_id and r.board_id=workspace_model_feedback.board_id));
grant select on public.workspace_orgs,public.workspace_org_members,public.workspace_org_policy,public.workspace_board_policy,public.workspace_model_runs,public.workspace_model_feedback to authenticated;grant insert on public.workspace_model_feedback to authenticated;
create function public.create_workspace_org(p_name text) returns uuid language plpgsql security definer set search_path=public as $$declare oid uuid;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;insert into workspace_orgs(name,owner_id) values(trim(p_name),auth.uid()) returning id into oid;insert into workspace_org_members values(oid,auth.uid(),'owner');insert into workspace_org_policy(org_id) values(oid);return oid;end $$;
create function public.set_org_member(p_org uuid,p_email text,p_role text) returns void language plpgsql security definer set search_path=public as $$declare uid uuid;begin
 if not public.workspace_org_admin(p_org) then raise exception 'Organization admin required';end if;select id into uid from profiles where lower(email)=lower(trim(p_email));if uid is null then raise exception 'This person must sign in to Vibe Board first';end if;
 if exists(select 1 from workspace_orgs where id=p_org and owner_id=uid) then raise exception 'Owner membership cannot be removed or changed';end if;
 if p_role='remove' then delete from workspace_org_members where org_id=p_org and user_id=uid;elsif p_role in ('admin','member') then insert into workspace_org_members values(p_org,uid,p_role) on conflict(org_id,user_id) do update set role=excluded.role;else raise exception 'Invalid organization role';end if;end $$;
create function public.set_org_policy(p_org uuid,p_policy jsonb) returns void language plpgsql security definer set search_path=public as $$begin
 if not public.workspace_org_admin(p_org) then raise exception 'Organization admin required';end if;if jsonb_typeof(p_policy)<>'object' or octet_length(p_policy::text)>131072 then raise exception 'Invalid policy';end if;
 insert into workspace_org_policy(org_id,policy) values(p_org,p_policy) on conflict(org_id) do update set policy=excluded.policy,updated_at=now();end $$;
create function public.set_workspace_policy(p_board uuid,p_org uuid,p_policy jsonb) returns void language plpgsql security definer set search_path=public as $$declare previous_org uuid;begin
 if public.board_role(p_board) is distinct from 'owner' then raise exception 'Board owner required';end if;
 select org_id into previous_org from workspace_board_policy where board_id=p_board;
 if previous_org is not null and previous_org is distinct from p_org and not public.workspace_org_admin(previous_org) then raise exception 'Current organization admin required to detach its policy';end if;
 if p_org is not null and not public.workspace_org_admin(p_org) then raise exception 'Organization admin required to attach its policy';end if;
 if jsonb_typeof(p_policy)<>'object' or octet_length(p_policy::text)>131072 then raise exception 'Invalid policy';end if;
 insert into workspace_board_policy(board_id,org_id,policy) values(p_board,p_org,p_policy) on conflict(board_id) do update set org_id=excluded.org_id,policy=excluded.policy,updated_at=now();
 insert into workspace_audit(board_id,actor_id,action,source,detail) values(p_board,auth.uid(),'policy.updated','database',jsonb_build_object('org_id',p_org));end $$;
create function public.workspace_runtime(p_board uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare b workspace_board_policy;o workspace_org_policy;begin
 if not public.is_board_member(p_board) then raise exception 'Board membership required';end if;select * into b from workspace_board_policy where board_id=p_board;select * into o from workspace_org_policy where org_id=b.org_id;
 return jsonb_build_object('boardPolicy',coalesce(b.policy,'{}'),'orgPolicy',coalesce(o.policy,'{}'),'orgId',b.org_id,'policyRevision',md5(coalesce(b.policy,'{}')::text||coalesce(o.policy,'{}')::text),'runs',coalesce((select jsonb_agg(r) from(select * from workspace_model_runs where board_id=p_board order by created_at desc limit 100) r),'[]'),'feedback',coalesce((select jsonb_agg(f) from(select * from workspace_model_feedback where board_id=p_board order by created_at desc limit 100) f),'[]'));end $$;
create function public.workspace_meter(p_message text,p_proof text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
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
revoke all on function public.create_workspace_org(text),public.set_org_member(uuid,text,text),public.set_org_policy(uuid,jsonb),public.set_workspace_policy(uuid,uuid,jsonb),public.workspace_runtime(uuid),public.workspace_meter(text,text) from public;
grant execute on function public.create_workspace_org(text),public.set_org_member(uuid,text,text),public.set_org_policy(uuid,jsonb),public.set_workspace_policy(uuid,uuid,jsonb),public.workspace_runtime(uuid),public.workspace_meter(text,text) to authenticated;
commit;

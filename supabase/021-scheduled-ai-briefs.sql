begin;
create extension if not exists pg_net;
alter table vibe_private.runtime_secret add column if not exists brief_webhook text;
alter table public.workspace_brief_schedules add column if not exists ai_enabled boolean not null default false;
alter table public.workspace_daily_briefs add column if not exists dispatch_attempts integer not null default 0;
alter table public.workspace_daily_briefs add column if not exists dispatch_after timestamptz;
alter table public.workspace_daily_briefs add column if not exists dispatch_request_id bigint;
create or replace function public.set_daily_brief_options(p_board uuid,p_time text,p_timezone text,p_enabled boolean,p_ai_enabled boolean) returns void language plpgsql security definer set search_path=public as $$begin
 perform public.set_daily_brief(p_board,p_time,p_timezone,p_enabled);update workspace_brief_schedules set ai_enabled=p_ai_enabled where board_id=p_board and user_id=auth.uid();
end $$;
revoke all on function public.set_daily_brief_options(uuid,text,text,boolean,boolean) from public;grant execute on function public.set_daily_brief_options(uuid,text,text,boolean,boolean) to authenticated;
create or replace function public.scheduled_brief_work(p_message text,p_proof text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m jsonb;r workspace_daily_briefs;s workspace_brief_schedules;secret text;meter_result jsonb;begin
 select value into secret from vibe_private.runtime_secret where id=true;if secret is null or p_proof is distinct from encode(extensions.hmac(p_message,secret,'sha256'),'hex') then raise exception 'Scheduled service signature required';end if;m=p_message::jsonb;if abs(extract(epoch from(now()-(m->>'issuedAt')::timestamptz)))>300 then raise exception 'Scheduled request expired';end if;
 select * into r from workspace_daily_briefs where id=(m->>'jobId')::uuid and board_id=(m->>'boardId')::uuid and user_id=(m->>'userId')::uuid for update;
 select * into s from workspace_brief_schedules where board_id=r.board_id and user_id=r.user_id;
 if r.id is null or not s.enabled or not s.ai_enabled or not exists(select 1 from board_members where board_id=r.board_id and user_id=r.user_id) then raise exception 'Active personal schedule and board membership required';end if;
 perform set_config('request.jwt.claim.sub',r.user_id::text,true);
 if m->>'op'='claim' then
  if r.status='summarized' or r.status='generating' and r.claim_until>now() then return jsonb_build_object('claimed',false);end if;
  update workspace_daily_briefs set status='generating',claim_until=now()+interval '5 minutes',last_error=null,run_id=null where id=r.id returning * into r;
  return jsonb_build_object('claimed',true,'brief',to_jsonb(r),'runtime',public.workspace_runtime(r.board_id),'timezone',s.timezone,'preferences',coalesce((select preferences from workspace_personal_settings where user_id=r.user_id),'{}'));
 elsif m->>'op' in ('reserve','finish') then
  if r.status<>'generating' or r.claim_until<now() then raise exception 'Scheduled claim expired';end if;
  if (m#>>'{meter,boardId}')::uuid is distinct from r.board_id or (m#>>'{meter,userId}')::uuid is distinct from r.user_id then raise exception 'Scheduled actor mismatch';end if;
  if m->>'op'='reserve' and (m#>>'{meter,task}'<>'orchestrator' or m#>>'{meter,routing,scheduledJob}' is distinct from r.id::text or exists(select 1 from workspace_model_runs where id=r.run_id and status in ('reserved','completed')) or (select count(*) from workspace_model_runs where board_id=r.board_id and actor_id=r.user_id and routing->>'scheduledJob'=r.id::text and created_at>=r.claim_until-interval '5 minutes')>=2) then raise exception 'At most two sequential coordinator attempts per claim';end if;
  if m->>'op'='finish' and (m#>>'{meter,runId}')::uuid is distinct from r.run_id then raise exception 'Scheduled run mismatch';end if;
  m=jsonb_set(m,'{meter,op}',m->'op');meter_result=public.workspace_meter((m->'meter')::text,encode(extensions.hmac((m->'meter')::text,secret,'sha256'),'hex'));
  if m->>'op'='reserve' then update workspace_daily_briefs set run_id=(m#>>'{meter,runId}')::uuid where id=r.id;end if;return meter_result;
 elsif m->>'op'='complete' then
  if r.run_id is distinct from (m->>'runId')::uuid or not exists(select 1 from workspace_model_runs where id=r.run_id and actor_id=r.user_id and status='completed') then raise exception 'Completed measured run required';end if;
  update workspace_daily_briefs set status='summarized',ai_summary=left(m->>'text',16000),model=left(m->>'model',200),claim_until=null,last_error=null where id=r.id;
 elsif m->>'op'='release' then update workspace_daily_briefs set status='pending_ai',claim_until=null,last_error=left(m->>'error',500) where id=r.id;
 else raise exception 'Unsupported scheduled operation';end if;return jsonb_build_object('saved',true);
end $$;
revoke all on function public.scheduled_brief_work(text,text) from public;grant execute on function public.scheduled_brief_work(text,text) to anon,authenticated;
create or replace function public.dispatch_daily_briefs() returns integer language plpgsql security definer set search_path=public,extensions as $$declare r record;secret text;webhook text;raw text;request_id bigint;sent integer=0;begin
 perform public.generate_daily_briefs();select value,brief_webhook into secret,webhook from vibe_private.runtime_secret where id=true;if webhook is null then return 0;end if;
 for r in select b.* from workspace_daily_briefs b join workspace_brief_schedules s on s.board_id=b.board_id and s.user_id=b.user_id where s.enabled and s.ai_enabled and b.status<>'summarized' and (b.claim_until is null or b.claim_until<now()) and b.dispatch_attempts<3 and (b.dispatch_after is null or b.dispatch_after<now()) for update of b skip locked loop
  raw=jsonb_build_object('op','claim','jobId',r.id,'boardId',r.board_id,'userId',r.user_id,'issuedAt',now())::text;
  select net.http_post(url:=webhook,body:=jsonb_build_object('message',raw,'proof',encode(extensions.hmac(raw,secret,'sha256'),'hex')),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=120000) into request_id;
  update workspace_daily_briefs set dispatch_request_id=request_id,dispatch_attempts=dispatch_attempts+1,dispatch_after=now()+interval '15 minutes' where id=r.id;sent=sent+1;
 end loop;return sent;
end $$;
revoke all on function public.dispatch_daily_briefs() from public;
commit;

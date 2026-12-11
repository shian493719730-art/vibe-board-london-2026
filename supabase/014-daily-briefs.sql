begin;
create extension if not exists pg_cron;
create table public.workspace_brief_schedules(board_id uuid not null references public.boards(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,time_of_day time not null default '08:30',timezone text not null default 'Europe/London',enabled boolean not null default false,primary key(board_id,user_id));
create table public.workspace_daily_briefs(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,day date not null,board_version integer not null,body text not null,sources jsonb not null default '[]',status text not null default 'pending_ai' check(status in ('pending_ai','generating','summarized')),claim_until timestamptz,ai_summary text,model text,run_id uuid references public.workspace_model_runs(id),last_error text,created_at timestamptz not null default now(),unique(board_id,user_id,day));
alter table public.workspace_brief_schedules enable row level security;alter table public.workspace_daily_briefs enable row level security;
create policy brief_schedule_read on public.workspace_brief_schedules for select to authenticated using(user_id=auth.uid() and public.is_board_member(board_id));
create policy daily_brief_read on public.workspace_daily_briefs for select to authenticated using(user_id=auth.uid() and public.is_board_member(board_id));
grant select on public.workspace_brief_schedules,public.workspace_daily_briefs to authenticated;
revoke truncate,references,trigger on public.workspace_brief_schedules,public.workspace_daily_briefs from anon,authenticated;
create function public.set_daily_brief(p_board uuid,p_time text,p_timezone text,p_enabled boolean) returns void language plpgsql security definer set search_path=public as $$begin
 if not public.is_board_member(p_board) then raise exception 'Board membership required';end if;if not exists(select 1 from pg_timezone_names where name=p_timezone) then raise exception 'Use an IANA timezone';end if;
 insert into workspace_brief_schedules(board_id,user_id,time_of_day,timezone,enabled) values(p_board,auth.uid(),p_time::time,p_timezone,p_enabled) on conflict(board_id,user_id) do update set time_of_day=excluded.time_of_day,timezone=excluded.timezone,enabled=excluded.enabled;end $$;
create function public.generate_daily_briefs() returns integer language plpgsql security definer set search_path=public as $$
declare s record;brief uuid;body_text text;material jsonb;created integer=0;local_day date;
begin
 for s in select sch.*,b.name,b.version,b.doc from workspace_brief_schedules sch join board_members bm on bm.board_id=sch.board_id and bm.user_id=sch.user_id join boards b on b.id=sch.board_id where sch.enabled loop
  local_day=(now() at time zone s.timezone)::date;if (now() at time zone s.timezone)::time<s.time_of_day or exists(select 1 from workspace_daily_briefs where board_id=s.board_id and user_id=s.user_id and day=local_day) then continue;end if;
  select coalesce(jsonb_agg(jsonb_build_object('id','project:'||(i->>'id'),'title',i->>'title','text',concat_ws(E'\n',i->>'title',i->>'status','Due: '||(i->>'due'),'Brief: '||(i->>'brief')))),'[]') into material from jsonb_array_elements(s.doc->'items') i where i->>'type'='project';
  material=material||coalesce((select jsonb_agg(jsonb_build_object('id','discussion:'||d.id,'title',d.kind,'text',d.body)) from(select * from discussions where board_id=s.board_id and created_at>=now()-interval '24 hours' order by created_at desc limit 15) d),'[]');
  material=material||coalesce((select jsonb_agg(jsonb_build_object('id','handoff:'||h.id,'title','Confirmed handoff','text',h.summary)) from(select * from handoffs where board_id=s.board_id and created_at>=now()-interval '24 hours' order by created_at desc limit 10) h),'[]');
  body_text=s.name||' · published version '||s.version||E'\n'||(select string_agg((x->>'title')||': '||(x->>'text'),E'\n\n') from jsonb_array_elements(material) x);body_text=left(coalesce(body_text,s.name||': no recorded work yet.'),50000);
  insert into workspace_daily_briefs(board_id,user_id,day,board_version,body,sources) values(s.board_id,s.user_id,local_day,s.version,body_text,material) on conflict do nothing returning id into brief;
  if brief is not null then insert into workspace_notifications(board_id,recipient_id,actor_id,kind,reference_id,body) values(s.board_id,s.user_id,s.user_id,'brief',brief::text,'Your daily source digest is ready: '||s.name);created=created+1;end if;
 end loop;return created;
end $$;
create function public.daily_brief_action(p_id uuid,p_action text,p_text text default null,p_model text default null,p_run uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$declare r workspace_daily_briefs;begin
 select * into r from workspace_daily_briefs where id=p_id and user_id=auth.uid() for update;if r.id is null or not public.is_board_member(r.board_id) then raise exception 'Private brief access required';end if;
 if p_action='claim' then if r.status='summarized' or r.status='generating' and r.claim_until>now() then return jsonb_build_object('claimed',false);end if;update workspace_daily_briefs set status='generating',claim_until=now()+interval '3 minutes',last_error=null where id=p_id returning * into r;return jsonb_build_object('claimed',true,'brief',to_jsonb(r));
 elsif p_action='finish' then
  if r.status<>'generating' or not exists(select 1 from workspace_model_runs where id=p_run and board_id=r.board_id and actor_id=auth.uid() and status='completed') then raise exception 'A completed authenticated model run is required';end if;
  update workspace_daily_briefs set status='summarized',ai_summary=left(p_text,16000),model=left(p_model,200),run_id=p_run,claim_until=null where id=p_id returning * into r;
 elsif p_action='release' then update workspace_daily_briefs set status='pending_ai',claim_until=null,last_error=left(p_text,500) where id=p_id returning * into r;
 else raise exception 'Unsupported brief action';end if;return to_jsonb(r);end $$;
revoke all on function public.set_daily_brief(uuid,text,text,boolean),public.generate_daily_briefs(),public.daily_brief_action(uuid,text,text,text,uuid) from public;
grant execute on function public.set_daily_brief(uuid,text,text,boolean),public.daily_brief_action(uuid,text,text,text,uuid) to authenticated;
select cron.schedule('vibe-board-daily-source-digests','* * * * *','select public.generate_daily_briefs()');
alter publication supabase_realtime add table public.workspace_daily_briefs;
commit;

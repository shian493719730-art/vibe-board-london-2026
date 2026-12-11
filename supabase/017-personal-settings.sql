begin;
create table public.workspace_personal_settings(user_id uuid primary key references public.profiles(id) on delete cascade,preferences jsonb not null default '{}',growth jsonb not null default '{}',updated_at timestamptz not null default now(),check(octet_length(preferences::text)<16000),check(octet_length(growth::text)<100000));
alter table public.workspace_personal_settings enable row level security;
create policy personal_settings_read on public.workspace_personal_settings for select to authenticated using(user_id=auth.uid());
grant select on public.workspace_personal_settings to authenticated;
revoke truncate,references,trigger on public.workspace_personal_settings from anon,authenticated;
create function public.save_personal_settings(p_preferences jsonb default null,p_board uuid default null,p_growth jsonb default null) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if p_board is not null and not public.is_board_member(p_board) then raise exception 'Board membership required';end if;
 if p_preferences is not null and jsonb_typeof(p_preferences)<>'object' or p_growth is not null and jsonb_typeof(p_growth)<>'object' then raise exception 'Settings must be objects';end if;
 insert into workspace_personal_settings(user_id) values(auth.uid()) on conflict do nothing;
 update workspace_personal_settings set preferences=preferences||coalesce(p_preferences,'{}'),growth=case when p_board is null or p_growth is null then growth else jsonb_set(growth,array[p_board::text],coalesce(growth->p_board::text,'{}')||p_growth,true) end,updated_at=now() where user_id=auth.uid();
end $$;
revoke all on function public.save_personal_settings(jsonb,uuid,jsonb) from public;
grant execute on function public.save_personal_settings(jsonb,uuid,jsonb) to authenticated;
commit;

-- Relay: apply to the independent Relay project only.
begin;
create table if not exists public.relay_office_boards(id uuid primary key,owner_id uuid not null references auth.users(id) on delete cascade,data jsonb not null,rev integer not null default 0,touched timestamptz not null default now());
alter table public.relay_office_boards enable row level security;
revoke all on public.relay_office_boards from public,anon,authenticated;
grant select,insert,update on public.relay_office_boards to authenticated;
drop policy if exists relay_office_owner on public.relay_office_boards;
create policy relay_office_owner on public.relay_office_boards for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
insert into storage.buckets(id,name,public) values('relay-office-files','relay-office-files',false) on conflict(id) do nothing;
drop policy if exists relay_office_private on storage.objects;
create policy relay_office_private on storage.objects for all to authenticated using(bucket_id='relay-office-files' and (storage.foldername(name))[1]=(select auth.uid())::text) with check(bucket_id='relay-office-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
do $$ begin if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='relay_office_boards') then alter publication supabase_realtime add table public.relay_office_boards; end if; end $$;
commit;

begin;

create schema if not exists relay_private;

create table if not exists relay_private.team_members (
 board_id uuid not null references public.relay_office_boards(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 primary key (board_id, member_id)
);
create index if not exists relay_team_member_boards on relay_private.team_members(member_id, board_id);

create table if not exists relay_private.team_invites (
 token_hash bytea primary key,
 board_id uuid not null references public.relay_office_boards(id) on delete cascade,
 expires_at timestamptz not null,
 claimed_by uuid references auth.users(id) on delete cascade
);
create index if not exists relay_team_invites_board on relay_private.team_invites(board_id);

alter table relay_private.team_members add column if not exists role text not null default 'editor' check (role in ('editor','reviewer'));
alter table relay_private.team_invites add column if not exists role text not null default 'editor' check (role in ('editor','reviewer'));

alter table relay_private.team_members enable row level security;
alter table relay_private.team_invites enable row level security;
revoke all on schema relay_private from public, anon, authenticated;
grant usage on schema relay_private to authenticated;

create or replace function relay_private.my_team_boards()
returns setof uuid language sql stable security definer set search_path = ''
as $$
 select board_id from relay_private.team_members where member_id = (select auth.uid())
$$;
revoke all on function relay_private.my_team_boards() from public, anon, authenticated;
grant execute on function relay_private.my_team_boards() to authenticated;

drop policy if exists relay_team_read on public.relay_office_boards;
create policy relay_team_read on public.relay_office_boards for select to authenticated
using (data->>'format' = 'relay-canvas-v1' and id in (select relay_private.my_team_boards()));

drop policy if exists relay_team_read_files on storage.objects;
create policy relay_team_read_files on storage.objects for select to authenticated using (
 bucket_id = 'relay-office-files' and exists (
  select 1 from public.relay_office_boards board
  where board.id::text = (storage.foldername(name))[2]
    and board.data->>'format' = 'relay-canvas-v1'
    and board.data->'files' @> jsonb_build_array(jsonb_build_object('cloudPath', storage.objects.name))
 )
);

create or replace function public.relay_team_invite(p_board_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
 secret uuid := gen_random_uuid();
begin
 if not exists (
  select 1 from public.relay_office_boards
  where id = p_board_id and owner_id = auth.uid() and data->>'format' = 'relay-canvas-v1'
 ) then
  raise exception '只有画板所有者可以邀请成员';
 end if;
 delete from relay_private.team_invites
 where board_id = p_board_id and expires_at <= now();
 insert into relay_private.team_invites(token_hash, board_id, expires_at)
 values (sha256(convert_to(secret::text, 'UTF8')), p_board_id, now() + interval '24 hours');
 return secret;
end;
$$;

create or replace function public.relay_team_join(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 invite relay_private.team_invites%rowtype;
 person uuid := auth.uid();
begin
 if person is null then raise exception '请先登录'; end if;
 select * into invite from relay_private.team_invites where token_hash=sha256(convert_to(p_token::text,'UTF8')) for update;
 if not found then raise exception '邀请无效或已失效'; end if;
 if invite.claimed_by=person and exists (
  select 1 from relay_private.team_members where board_id=invite.board_id and member_id=person
 ) then return invite.board_id; end if;
 if invite.claimed_by is not null or invite.expires_at<=now() then raise exception '邀请已使用或已过期'; end if;
 if exists (select 1 from public.relay_office_boards where id=invite.board_id and owner_id=person) then
  raise exception '你已经是此画板的所有者';
 end if;
 insert into relay_private.team_members(board_id,member_id,role) values(invite.board_id,person,invite.role)
 on conflict (board_id,member_id) do update set role=excluded.role;
 update relay_private.team_invites set claimed_by=person where token_hash=invite.token_hash;
 return invite.board_id;
end;
$$;

create or replace function public.relay_team_save(p_board_id uuid, p_expected_rev integer, p_data jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
 next_rev integer;
begin
 if p_data->>'format' is distinct from 'relay-canvas-v1' or jsonb_typeof(p_data->'board') is distinct from 'object'
   or jsonb_typeof(p_data->'files') is distinct from 'array' or jsonb_typeof(p_data->'projects') is distinct from 'array'
   or jsonb_typeof(p_data->'notes') is distinct from 'array' or jsonb_typeof(p_data->'links') is distinct from 'array' then
  raise exception '画板数据格式不正确';
 end if;
 update public.relay_office_boards board set data=p_data,rev=board.rev+1,touched=now()
 where board.id=p_board_id and board.rev=p_expected_rev and board.data->>'format'='relay-canvas-v1'
   and board.data->'board'->>'id'=p_data->'board'->>'id'
   and (board.owner_id=auth.uid() or exists(
    select 1 from relay_private.team_members where board_id=board.id and member_id=auth.uid() and role='editor'
   ))
 returning board.rev into next_rev;
 if not found then raise exception '云端版本已更新，或你没有发布权限'; end if;
 return next_rev;
end;
$$;

create or replace function public.relay_team_revoke(p_board_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
 if not exists (
  select 1 from public.relay_office_boards where id = p_board_id and owner_id = auth.uid()
 ) then raise exception '只有画板所有者可以收回团队访问'; end if;
 delete from relay_private.team_invites where board_id = p_board_id;
 delete from relay_private.team_members where board_id = p_board_id;
end;
$$;

revoke all on function public.relay_team_invite(uuid), public.relay_team_join(uuid),
 public.relay_team_save(uuid, integer, jsonb), public.relay_team_revoke(uuid) from public, anon, authenticated;
grant execute on function public.relay_team_invite(uuid), public.relay_team_join(uuid),
 public.relay_team_save(uuid, integer, jsonb), public.relay_team_revoke(uuid) to authenticated;

commit;

begin;
alter table relay_private.team_members add column if not exists role text not null default 'editor' check (role in ('editor','reviewer'));
alter table relay_private.team_invites add column if not exists role text not null default 'editor' check (role in ('editor','reviewer'));

create or replace function public.relay_team_invite_role(p_board_id uuid, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 token uuid;
begin
 if p_role is null or p_role not in ('editor','reviewer') then raise exception '邀请角色无效'; end if;
 token := public.relay_team_invite(p_board_id);
 update relay_private.team_invites set role=p_role where token_hash=sha256(convert_to(token::text,'UTF8'));
 return token;
end;
$$;

create or replace function public.relay_team_join(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 invite relay_private.team_invites%rowtype;
 person uuid := auth.uid();
begin
 if person is null then raise exception '请先登录'; end if;
 select * into invite from relay_private.team_invites where token_hash=sha256(convert_to(p_token::text,'UTF8')) for update;
 if not found then raise exception '邀请无效或已失效'; end if;
 if invite.claimed_by=person and exists (
  select 1 from relay_private.team_members where board_id=invite.board_id and member_id=person
 ) then return invite.board_id; end if;
 if invite.claimed_by is not null or invite.expires_at<=now() then raise exception '邀请已使用或已过期'; end if;
 if exists (select 1 from public.relay_office_boards where id=invite.board_id and owner_id=person) then
  raise exception '你已经是此画板的所有者';
 end if;
 insert into relay_private.team_members(board_id,member_id,role) values(invite.board_id,person,invite.role)
 on conflict (board_id,member_id) do update set role=excluded.role;
 update relay_private.team_invites set claimed_by=person where token_hash=invite.token_hash;
 return invite.board_id;
end;
$$;

create or replace function public.relay_team_save(p_board_id uuid, p_expected_rev integer, p_data jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
 next_rev integer;
begin
 if p_data->>'format' is distinct from 'relay-canvas-v1' or jsonb_typeof(p_data->'board') is distinct from 'object'
   or jsonb_typeof(p_data->'files') is distinct from 'array' or jsonb_typeof(p_data->'projects') is distinct from 'array'
   or jsonb_typeof(p_data->'notes') is distinct from 'array' or jsonb_typeof(p_data->'links') is distinct from 'array' then
  raise exception '画板数据格式不正确';
 end if;
 update public.relay_office_boards board set data=p_data,rev=board.rev+1,touched=now()
 where board.id=p_board_id and board.rev=p_expected_rev and board.data->>'format'='relay-canvas-v1'
   and board.data->'board'->>'id'=p_data->'board'->>'id'
   and (board.owner_id=auth.uid() or exists(
    select 1 from relay_private.team_members where board_id=board.id and member_id=auth.uid() and role='editor'
   ))
 returning board.rev into next_rev;
 if not found then raise exception '云端版本已更新，或你没有发布权限'; end if;
 return next_rev;
end;
$$;

create or replace function public.relay_team_roster(p_board_id uuid)
returns table(member_id uuid, role text) language sql stable security definer set search_path = '' as $$
 select board.owner_id, 'owner'::text from public.relay_office_boards board
 where board.id=p_board_id and (board.owner_id=auth.uid() or board.id in (select relay_private.my_team_boards()))
 union all
 select membership.member_id,membership.role from relay_private.team_members membership
 join public.relay_office_boards board on board.id=membership.board_id
 where board.id=p_board_id and (board.owner_id=auth.uid() or board.id in (select relay_private.my_team_boards()))
$$;

create table if not exists public.relay_team_discussion (
 id uuid primary key default gen_random_uuid(),
 board_id uuid not null references public.relay_office_boards(id) on delete cascade,
 author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 project_id text check (project_id is null or length(project_id) between 1 and 180),
 kind text not null check (kind in ('comment','decision')),
 body text not null check (length(btrim(body)) between 1 and 2400),
 created_at timestamptz not null default now()
);
create index if not exists relay_discussion_board_date on public.relay_team_discussion(board_id,created_at desc);
alter table public.relay_team_discussion enable row level security;
revoke all on public.relay_team_discussion from public,anon,authenticated;
grant select, insert(board_id, project_id, kind, body) on public.relay_team_discussion to authenticated;
drop policy if exists relay_discussion_team_read on public.relay_team_discussion;
create policy relay_discussion_team_read on public.relay_team_discussion for select to authenticated using (
 exists(select 1 from public.relay_office_boards board where board.id=relay_team_discussion.board_id and board.data->>'format'='relay-canvas-v1'
   and (board.owner_id=(select auth.uid()) or board.id in (select relay_private.my_team_boards())))
);
drop policy if exists relay_discussion_team_add on public.relay_team_discussion;
create policy relay_discussion_team_add on public.relay_team_discussion for insert to authenticated with check (
 author_id=(select auth.uid()) and exists (
  select 1 from public.relay_office_boards board where board.id=relay_team_discussion.board_id and board.data->>'format'='relay-canvas-v1'
   and (board.owner_id=(select auth.uid()) or board.id in (select relay_private.my_team_boards()))
   and (relay_team_discussion.project_id is null or board.data->'projects' @> jsonb_build_array(jsonb_build_object('id',relay_team_discussion.project_id)))
 )
);
do $$ begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='relay_team_discussion') then
  alter publication supabase_realtime add table public.relay_team_discussion;
 end if;
end $$;
revoke all on function public.relay_team_invite_role(uuid,text),public.relay_team_roster(uuid) from public,anon,authenticated;
grant execute on function public.relay_team_invite_role(uuid,text),public.relay_team_roster(uuid) to authenticated;
commit;
notify pgrst, 'reload schema';

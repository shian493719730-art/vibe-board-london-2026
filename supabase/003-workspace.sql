-- Relay：画板、成员、邀请、版本、项目、连线、交接、讨论与附件权限
-- 在 Supabase SQL 编辑器中整段执行，或用 supabase db push。

create extension if not exists pgcrypto with schema extensions;

-- ---------- 表 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  doc jsonb not null default '{"schema":1,"items":[],"links":[]}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.board_members (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'reviewer')),
  added_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table if not exists public.board_invites (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  token_hash text not null unique,
  role text not null check (role in ('editor', 'reviewer')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  used_at timestamptz,
  used_by uuid references public.profiles(id),
  revoked_at timestamptz
);

create table if not exists public.board_versions (
  board_id uuid not null references public.boards(id) on delete cascade,
  version integer not null,
  doc jsonb not null,
  published_by uuid references public.profiles(id),
  note text,
  created_at timestamptz not null default now(),
  primary key (board_id, version)
);

create table if not exists public.projects (
  board_id uuid not null references public.boards(id) on delete cascade,
  item_id text not null,
  title text,
  stage text,
  owner_role text,
  status text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (board_id, item_id)
);

create table if not exists public.links (
  board_id uuid not null references public.boards(id) on delete cascade,
  link_id text not null,
  from_item text not null,
  to_item text not null,
  label text,
  primary key (board_id, link_id)
);

create table if not exists public.handoffs (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  link_id text,
  from_item text not null,
  to_item text not null,
  summary text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.discussions (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  project_item text,
  kind text not null default 'comment' check (kind in ('comment', 'decision')),
  body text not null check (char_length(body) between 1 and 4000),
  author_id uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists discussions_board_idx on public.discussions (board_id, created_at);
create index if not exists handoffs_board_idx on public.handoffs (board_id, created_at);
create index if not exists members_user_idx on public.board_members (user_id);

-- ---------- 资料表自动建档 ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, email, display_name)
select id, email, coalesce(raw_user_meta_data ->> 'display_name', split_part(email, '@', 1)) from auth.users
on conflict (id) do nothing;

-- ---------- 权限判断（security definer，避免行级权限递归） ----------
create or replace function public.board_role(p_board uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.board_members where board_id = p_board and user_id = auth.uid()
$$;

create or replace function public.is_board_member(p_board uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.board_members where board_id = p_board and user_id = auth.uid())
$$;

create or replace function public.can_edit_board(p_board uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.board_members where board_id = p_board and user_id = auth.uid() and role in ('owner', 'editor'))
$$;

create or replace function public.shares_board_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.board_members a join public.board_members b on a.board_id = b.board_id
    where a.user_id = auth.uid() and b.user_id = p_user
  )
$$;

create or replace function public.try_uuid(t text) returns uuid
language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- ---------- 行级权限 ----------
alter table public.profiles enable row level security;
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.board_invites enable row level security;
alter table public.board_versions enable row level security;
alter table public.projects enable row level security;
alter table public.links enable row level security;
alter table public.handoffs enable row level security;
alter table public.discussions enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_board_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 画板的新建和发布只走下面的函数，直接写表一律拒绝。
create policy boards_select on public.boards for select to authenticated
  using (public.is_board_member(id));
create policy boards_delete on public.boards for delete to authenticated
  using (public.board_role(id) = 'owner');

create policy members_select on public.board_members for select to authenticated
  using (public.is_board_member(board_id));
create policy members_delete on public.board_members for delete to authenticated
  using (role <> 'owner' and (public.board_role(board_id) = 'owner' or user_id = auth.uid()));

create policy invites_select on public.board_invites for select to authenticated
  using (public.board_role(board_id) = 'owner');

create policy versions_select on public.board_versions for select to authenticated
  using (public.is_board_member(board_id));
create policy projects_select on public.projects for select to authenticated
  using (public.is_board_member(board_id));
create policy links_select on public.links for select to authenticated
  using (public.is_board_member(board_id));

create policy handoffs_select on public.handoffs for select to authenticated
  using (public.is_board_member(board_id));
create policy handoffs_insert on public.handoffs for insert to authenticated
  with check (public.can_edit_board(board_id) and created_by = auth.uid());

create policy discussions_select on public.discussions for select to authenticated
  using (public.is_board_member(board_id));
create policy discussions_insert on public.discussions for insert to authenticated
  with check (public.is_board_member(board_id) and author_id = auth.uid());

-- ---------- 函数 ----------
create or replace function public.my_boards()
returns table (id uuid, name text, version integer, updated_at timestamptz, role text, owner_id uuid)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.version, b.updated_at, m.role, b.owner_id
  from public.boards b join public.board_members m on m.board_id = b.id and m.user_id = auth.uid()
  order by b.updated_at desc
$$;

create or replace function public.create_board(p_name text, p_doc jsonb default null)
returns public.boards
language plpgsql security definer set search_path = public as $$
declare b public.boards;
begin
  if auth.uid() is null then raise exception '需要登录' using errcode = '42501'; end if;
  insert into public.profiles (id) values (auth.uid()) on conflict do nothing;
  insert into public.boards (name, owner_id, doc, updated_by)
  values (p_name, auth.uid(), coalesce(p_doc, '{"schema":1,"items":[],"links":[]}'::jsonb), auth.uid())
  returning * into b;
  insert into public.board_members (board_id, user_id, role, added_by) values (b.id, auth.uid(), 'owner', auth.uid());
  insert into public.board_versions (board_id, version, doc, published_by, note) values (b.id, b.version, b.doc, auth.uid(), '创建画板');
  return b;
end $$;

create or replace function public.rename_board(p_board uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_board(p_board) then raise exception '只有所有者或编辑者可以改名' using errcode = '42501'; end if;
  update public.boards set name = p_name where id = p_board;
end $$;

-- 发布：带版本检查。版本不一致时不写入，返回冲突信息，由网页保留本机编辑并引导合并。
create or replace function public.publish_board(p_board uuid, p_expected integer, p_doc jsonb, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cur integer;
  v_by uuid;
  v_at timestamptz;
begin
  if not public.can_edit_board(p_board) then
    raise exception '只有所有者或编辑者可以发布画板' using errcode = '42501';
  end if;
  select version, updated_by, updated_at into v_cur, v_by, v_at from public.boards where id = p_board for update;
  if v_cur is null then raise exception '画板不存在' using errcode = 'P0002'; end if;
  if v_cur <> p_expected then
    return jsonb_build_object('ok', false, 'conflict', true, 'current_version', v_cur, 'updated_by', v_by, 'updated_at', v_at);
  end if;

  update public.boards set doc = p_doc, version = v_cur + 1, updated_by = auth.uid(), updated_at = now() where id = p_board;
  insert into public.board_versions (board_id, version, doc, published_by, note) values (p_board, v_cur + 1, p_doc, auth.uid(), p_note);

  delete from public.projects where board_id = p_board
    and item_id not in (select x ->> 'id' from jsonb_array_elements(coalesce(p_doc -> 'items', '[]')) x where x ->> 'type' = 'project');
  insert into public.projects (board_id, item_id, title, stage, owner_role, status, data, updated_at)
  select p_board, x ->> 'id', x ->> 'title', x ->> 'stage', x ->> 'ownerRole', x ->> 'status', x, now()
  from jsonb_array_elements(coalesce(p_doc -> 'items', '[]')) x where x ->> 'type' = 'project'
  on conflict (board_id, item_id) do update set title = excluded.title, stage = excluded.stage,
    owner_role = excluded.owner_role, status = excluded.status, data = excluded.data, updated_at = now();

  delete from public.links where board_id = p_board;
  insert into public.links (board_id, link_id, from_item, to_item, label)
  select p_board, x ->> 'id', x ->> 'from', x ->> 'to', x ->> 'label'
  from jsonb_array_elements(coalesce(p_doc -> 'links', '[]')) x
  on conflict do nothing;

  return jsonb_build_object('ok', true, 'version', v_cur + 1);
end $$;

-- 邀请：只返回一次明文令牌，库里只存哈希；24 小时有效，只能用一次。
create or replace function public.create_invite(p_board uuid, p_role text)
returns table (invite_id uuid, token text, role text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
  v_inv public.board_invites;
begin
  if public.board_role(p_board) is distinct from 'owner' then
    raise exception '只有画板所有者可以邀请' using errcode = '42501';
  end if;
  if p_role not in ('editor', 'reviewer') then raise exception '角色只能是编辑者或审阅者'; end if;
  insert into public.board_invites (board_id, token_hash, role, created_by)
  values (p_board, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_role, auth.uid())
  returning * into v_inv;
  return query select v_inv.id, v_token, v_inv.role, v_inv.expires_at;
end $$;

create or replace function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_board uuid;
begin
  select board_id into v_board from public.board_invites where id = p_invite;
  if public.board_role(v_board) is distinct from 'owner' then raise exception '只有所有者可以撤回邀请' using errcode = '42501'; end if;
  update public.board_invites set revoked_at = now() where id = p_invite and used_at is null;
end $$;

create or replace function public.accept_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_inv public.board_invites;
  v_existing text;
begin
  if auth.uid() is null then raise exception '请先登录再接受邀请' using errcode = '42501'; end if;
  insert into public.profiles (id) values (auth.uid()) on conflict do nothing;
  select * into v_inv from public.board_invites
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if v_inv.id is null then raise exception '邀请链接无效' using errcode = 'P0002'; end if;
  if v_inv.revoked_at is not null then raise exception '邀请已被撤回' using errcode = 'P0001'; end if;
  if v_inv.used_at is not null then raise exception '邀请已经使用过' using errcode = 'P0001'; end if;
  if v_inv.expires_at < now() then raise exception '邀请已过期' using errcode = 'P0001'; end if;

  select role into v_existing from public.board_members where board_id = v_inv.board_id and user_id = auth.uid();
  if v_existing is null then
    insert into public.board_members (board_id, user_id, role, added_by) values (v_inv.board_id, auth.uid(), v_inv.role, v_inv.created_by);
  elsif v_existing <> 'owner' then
    update public.board_members set role = v_inv.role where board_id = v_inv.board_id and user_id = auth.uid();
  end if;
  update public.board_invites set used_at = now(), used_by = auth.uid() where id = v_inv.id;
  return jsonb_build_object('board_id', v_inv.board_id, 'role', coalesce(case when v_existing = 'owner' then 'owner' end, v_inv.role));
end $$;

create or replace function public.list_board_members(p_board uuid)
returns table (user_id uuid, role text, email text, display_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_board_member(p_board) then raise exception '你不是这个画板的成员' using errcode = '42501'; end if;
  return query select m.user_id, m.role, p.email, p.display_name, m.created_at
    from public.board_members m left join public.profiles p on p.id = m.user_id
    where m.board_id = p_board order by m.created_at;
end $$;

create or replace function public.set_member_role(p_board uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.board_role(p_board) is distinct from 'owner' then raise exception '只有所有者可以修改权限' using errcode = '42501'; end if;
  if p_role not in ('editor', 'reviewer') then raise exception '角色只能是编辑者或审阅者'; end if;
  update public.board_members set role = p_role where board_id = p_board and user_id = p_user and role <> 'owner';
end $$;

create or replace function public.revoke_member(p_board uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.board_role(p_board) is distinct from 'owner' then raise exception '只有所有者可以撤回访问' using errcode = '42501'; end if;
  delete from public.board_members where board_id = p_board and user_id = p_user and role <> 'owner';
end $$;

-- 撤回全部团队访问：移除所有非所有者成员，作废未使用的邀请。
create or replace function public.revoke_all_access(p_board uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if public.board_role(p_board) is distinct from 'owner' then raise exception '只有所有者可以撤回访问' using errcode = '42501'; end if;
  delete from public.board_members where board_id = p_board and role <> 'owner';
  get diagnostics n = row_count;
  update public.board_invites set revoked_at = now() where board_id = p_board and used_at is null and revoked_at is null;
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'my_boards()', 'create_board(text, jsonb)', 'rename_board(uuid, text)', 'publish_board(uuid, integer, jsonb, text)',
    'create_invite(uuid, text)', 'revoke_invite(uuid)', 'accept_invite(text)', 'list_board_members(uuid)',
    'set_member_role(uuid, uuid, text)', 'revoke_member(uuid, uuid)', 'revoke_all_access(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- 私有附件 ----------
insert into storage.buckets (id, name, public) values ('relay-attachments', 'relay-attachments', false)
on conflict (id) do nothing;

-- 路径约定：<board_id>/<文件名>，第一段决定谁能访问。
create policy relay_attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'relay-attachments' and public.is_board_member(public.try_uuid((storage.foldername(name))[1])));
create policy relay_attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'relay-attachments' and public.can_edit_board(public.try_uuid((storage.foldername(name))[1])));
create policy relay_attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'relay-attachments' and public.can_edit_board(public.try_uuid((storage.foldername(name))[1])));

-- ---------- 实时同步 ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['boards', 'discussions', 'handoffs', 'board_members'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- This project disables implicit Data API grants: grant only the operations with RLS policies.
revoke all on public.profiles,public.boards,public.board_members,public.board_invites,public.board_versions,public.projects,public.links,public.handoffs,public.discussions from anon,authenticated;
grant select on public.profiles,public.boards,public.board_members,public.board_invites,public.board_versions,public.projects,public.links,public.handoffs,public.discussions to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant delete on public.boards,public.board_members to authenticated;
grant insert on public.handoffs,public.discussions to authenticated;
revoke execute on function public.board_role(uuid),public.is_board_member(uuid),public.can_edit_board(uuid),public.shares_board_with(uuid),public.try_uuid(text) from public,anon;
grant execute on function public.board_role(uuid),public.is_board_member(uuid),public.can_edit_board(uuid),public.shares_board_with(uuid),public.try_uuid(text) to authenticated;

-- Presence and cursor broadcasts use private board-scoped channels.
create policy vibe_presence_read on realtime.messages for select to authenticated using (
 extension in ('presence','broadcast') and public.is_board_member(public.try_uuid(replace((select realtime.topic()),'relay-presence-','')))
);
create policy vibe_presence_write on realtime.messages for insert to authenticated with check (
 extension in ('presence','broadcast') and public.is_board_member(public.try_uuid(replace((select realtime.topic()),'relay-presence-','')))
);
notify pgrst,'reload schema';

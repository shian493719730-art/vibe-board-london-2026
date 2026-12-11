begin;
alter table public.board_invites add column if not exists mentor_id uuid references public.profiles(id);
alter table public.board_invites add column if not exists assignment text check(length(assignment)<=300);
alter table public.board_members add column if not exists mentor_id uuid references public.profiles(id);
alter table public.board_members add column if not exists assignment text check(length(assignment)<=300);
create or replace function public.create_mentored_invite(p_board uuid,p_role text,p_mentor uuid,p_assignment text default '') returns table(invite_id uuid,token text,role text,expires_at timestamptz) language plpgsql security definer set search_path=public as $$declare r record;begin
 if p_mentor is null or not exists(select 1 from board_members bm where bm.board_id=p_board and bm.user_id=p_mentor and bm.role in ('owner','editor')) then raise exception 'Choose a current editor as mentor';end if;
 select * into r from create_invite(p_board,p_role);update board_invites set mentor_id=p_mentor,assignment=left(p_assignment,300) where id=r.invite_id;return query select r.invite_id,r.token,r.role,r.expires_at;
end $$;
revoke all on function public.create_mentored_invite(uuid,text,uuid,text) from public;
grant execute on function public.create_mentored_invite(uuid,text,uuid,text) to authenticated;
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
    insert into public.board_members (board_id, user_id, role, added_by, mentor_id, assignment) values (v_inv.board_id, auth.uid(), v_inv.role, v_inv.created_by, v_inv.mentor_id, v_inv.assignment);
  elsif v_existing <> 'owner' then
    update public.board_members set role = v_inv.role where board_id = v_inv.board_id and user_id = auth.uid();
  end if;
  update public.board_invites set used_at = now(), used_by = auth.uid() where id = v_inv.id;
  return jsonb_build_object('board_id', v_inv.board_id, 'role', coalesce(case when v_existing = 'owner' then 'owner' end, v_inv.role));
end $$;
commit;

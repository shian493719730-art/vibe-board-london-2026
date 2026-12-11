begin;
create table public.workspace_audit (
 id bigint generated always as identity primary key,
 board_id uuid,
 actor_id uuid,
 action text not null check(length(action)<=80),target text check(length(target)<=160),
 source text not null check(source in ('database','client')),
 detail jsonb not null default '{}' check(octet_length(detail::text)<=4000),created_at timestamptz not null default now()
);
alter table public.workspace_audit enable row level security;
create policy audit_read on public.workspace_audit for select to authenticated using(public.is_board_member(board_id));
create policy audit_append on public.workspace_audit for insert to authenticated with check(actor_id=auth.uid() and source='client' and public.is_board_member(board_id));
grant select,insert on public.workspace_audit to authenticated;
grant usage on sequence public.workspace_audit_id_seq to authenticated;
create function public.workspace_audit_trigger() returns trigger language plpgsql security definer set search_path=public as $$
declare b uuid; a text; t text; meta jsonb='{}';
begin
 if tg_table_name='boards' and tg_op='DELETE' then b=old.id;t=old.id::text;a='board.deleted';
 elsif tg_table_name='boards' then
  b=new.id;t=new.id::text;a='board.published';
  if old.version=new.version then return new;end if;
  meta=jsonb_build_object('version',new.version,'previous_version',old.version);
 elsif tg_table_name='board_members' then
  if tg_op='DELETE' then b=old.board_id;t=old.user_id::text;a='member.revoked';meta=jsonb_build_object('role',old.role);
  else b=new.board_id;t=new.user_id::text;a=case when tg_op='INSERT' then 'member.added' else 'member.updated' end;meta=jsonb_build_object('role',new.role);end if;
 elsif tg_table_name='board_invites' then
  b=new.board_id;t=new.id::text;a=case when tg_op='INSERT' then 'invite.created' when new.revoked_at is not null then 'invite.revoked' when new.used_at is not null then 'invite.accepted' else 'invite.updated' end;meta=jsonb_build_object('role',new.role);
 elsif tg_table_name='handoffs' then b=new.board_id;t=new.id::text;a='handoff.confirmed';meta=jsonb_build_object('from',new.from_item,'to',new.to_item);
 else return null;
 end if;
 insert into public.workspace_audit(board_id,actor_id,action,target,source,detail) values(b,auth.uid(),a,t,'database',meta);
 if tg_op='DELETE' then return old;else return new;end if;
end $$;
create trigger board_audit after update or delete on public.boards for each row execute function public.workspace_audit_trigger();
create trigger member_audit after insert or update or delete on public.board_members for each row execute function public.workspace_audit_trigger();
create trigger invite_audit after insert or update on public.board_invites for each row execute function public.workspace_audit_trigger();
create trigger handoff_audit after insert on public.handoffs for each row execute function public.workspace_audit_trigger();
commit;

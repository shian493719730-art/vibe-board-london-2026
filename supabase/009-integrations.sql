begin;
create table public.workspace_integrations(board_id uuid not null references public.boards(id) on delete cascade,kind text not null check(kind in ('slack','feishu','dingtalk','wecom','github','jira','feishu_docs')),config jsonb not null default '{}',encrypted_secret text,updated_at timestamptz not null default now(),primary key(board_id,kind));
alter table public.workspace_integrations enable row level security;
create policy integrations_metadata on public.workspace_integrations for select to authenticated using(public.is_board_member(board_id));
grant select(board_id,kind,config,updated_at) on public.workspace_integrations to authenticated;
create function public.workspace_connector(p_message text,p_proof text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare secret text;m jsonb;bid uuid;entry workspace_integrations;
begin
 select value into secret from vibe_private.runtime_secret where id=true;
 if secret is null or p_proof is distinct from encode(extensions.hmac(p_message,secret,'sha256'),'hex') then raise exception 'Trusted connector signature required';end if;
 m=p_message::jsonb;bid=(m->>'boardId')::uuid;if (m->>'userId')::uuid is distinct from auth.uid() then raise exception 'Actor mismatch';end if;
 if not public.is_board_member(bid) then raise exception 'Board membership required';end if;
 if m->>'op'='list' then return coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'config',config,'configured',encrypted_secret is not null or kind='github','updatedAt',updated_at)) from workspace_integrations where board_id=bid),'[]');end if;
 if m->>'op' in ('save','delete') and public.board_role(bid) is distinct from 'owner' then raise exception 'Board owner required';end if;
 if m->>'op'='save' then
  if octet_length(m::text)>24000 or jsonb_typeof(m->'config')<>'object' then raise exception 'Invalid connector configuration';end if;
  insert into workspace_integrations(board_id,kind,config,encrypted_secret) values(bid,m->>'kind',m->'config',m->>'encryptedSecret') on conflict(board_id,kind) do update set config=excluded.config,encrypted_secret=coalesce(excluded.encrypted_secret,workspace_integrations.encrypted_secret),updated_at=now();
  insert into workspace_audit(board_id,actor_id,action,source,target,detail) values(bid,auth.uid(),'connector.configured','database',m->>'kind','{}');return jsonb_build_object('saved',true);
 elsif m->>'op'='delete' then delete from workspace_integrations where board_id=bid and kind=m->>'kind';return jsonb_build_object('deleted',true);
 elsif m->>'op'='get' then select * into entry from workspace_integrations where board_id=bid and kind=m->>'kind';if entry.board_id is null then raise exception 'Connector not configured';end if;return to_jsonb(entry);
 elsif m->>'op' in ('sent','attempt') then
  if not public.can_edit_board(bid) then raise exception 'Editor required';end if;
  insert into workspace_audit(board_id,actor_id,action,source,target,detail) values(bid,auth.uid(),'connector.'||(m->>'op'),'server',m->>'kind',jsonb_build_object('receipt',m->>'receipt','recipient',m->>'recipient'));return jsonb_build_object('recorded',true);
 end if;raise exception 'Unsupported connector action';end $$;
revoke all on function public.workspace_connector(text,text) from public;grant execute on function public.workspace_connector(text,text) to authenticated;
commit;

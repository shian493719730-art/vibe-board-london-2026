begin;
create table public.workspace_batch_jobs(id uuid primary key,board_id uuid not null references public.boards(id) on delete cascade,actor_id uuid not null references public.profiles(id),title text not null,status text not null default 'preparing',cipher text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),check(length(cipher)<500000));
alter table public.workspace_batch_jobs enable row level security;
create policy batch_jobs_read on public.workspace_batch_jobs for select to authenticated using(actor_id=auth.uid() and public.is_board_member(board_id));
revoke all on public.workspace_batch_jobs from authenticated,anon;
grant select(id,board_id,actor_id,title,status,created_at,updated_at) on public.workspace_batch_jobs to authenticated;
revoke truncate,references,trigger on public.workspace_batch_jobs from anon,authenticated;
create function public.workspace_batch(p_message text,p_proof text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$declare m jsonb;secret text;r workspace_batch_jobs;begin
 select value into secret from vibe_private.runtime_secret where id=true;if secret is null or p_proof is distinct from encode(extensions.hmac(p_message,secret,'sha256'),'hex') then raise exception 'Trusted batch service signature required';end if;m=p_message::jsonb;
 if (m->>'userId')::uuid is distinct from auth.uid() or not public.is_board_member((m->>'boardId')::uuid) then raise exception 'Authenticated board membership required';end if;
 if m->>'op'='list' then return coalesce((select jsonb_agg(to_jsonb(j)-'cipher') from(select * from workspace_batch_jobs where board_id=(m->>'boardId')::uuid and actor_id=auth.uid() order by created_at desc limit 30) j),'[]');end if;
 if m->>'op'='create' then insert into workspace_batch_jobs(id,board_id,actor_id,title,cipher) values((m->>'id')::uuid,(m->>'boardId')::uuid,auth.uid(),left(m->>'title',160),m->>'cipher') returning * into r;
 else select * into r from workspace_batch_jobs where id=(m->>'id')::uuid and board_id=(m->>'boardId')::uuid and actor_id=auth.uid();if r.id is null then raise exception 'Private batch unavailable';end if;
 if m->>'op'='update' then update workspace_batch_jobs set status=left(m->>'status',50),cipher=m->>'cipher',updated_at=now() where id=r.id returning * into r;elsif m->>'op'<>'get' then raise exception 'Unsupported batch operation';end if;end if;
 return to_jsonb(r);
end $$;
revoke all on function public.workspace_batch(text,text) from public;grant execute on function public.workspace_batch(text,text) to authenticated;
commit;

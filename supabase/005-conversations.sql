begin;
create table if not exists public.vibe_threads (
 id uuid primary key, board_id uuid not null references public.boards(id) on delete cascade,
 created_by uuid not null references auth.users(id), title text not null check(length(title)<=200),
 visibility text not null default 'private' check(visibility in ('private','team')),
 pinned boolean not null default false, updated_at timestamptz not null default now()
);
create table if not exists public.vibe_messages (
 id uuid primary key, thread_id uuid not null references public.vibe_threads(id) on delete cascade,
 created_by uuid not null references auth.users(id), position integer not null check(position>=0),
 role text not null check(role in ('user','assistant','agent')), parts jsonb not null,
 created_at timestamptz not null default now(), check(octet_length(parts::text)<=150000)
);
create index if not exists vibe_thread_board on public.vibe_threads(board_id,updated_at desc);
create index if not exists vibe_message_thread on public.vibe_messages(thread_id,position);
alter table public.vibe_threads enable row level security;
alter table public.vibe_messages enable row level security;
create or replace function public.vibe_thread_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if new.board_id<>old.board_id or new.created_by<>old.created_by then raise exception 'Conversation ownership is immutable';end if;
 return new;
end $$;
drop trigger if exists vibe_thread_immutable on public.vibe_threads;
create trigger vibe_thread_immutable before update on public.vibe_threads for each row execute function public.vibe_thread_guard();
create policy vibe_threads_read on public.vibe_threads for select to authenticated using (
 exists(select 1 from public.board_members b where b.board_id=vibe_threads.board_id and b.user_id=auth.uid()) and (created_by=auth.uid() or visibility='team')
);
create policy vibe_threads_insert on public.vibe_threads for insert to authenticated with check(created_by=auth.uid() and exists(select 1 from public.board_members b where b.board_id=vibe_threads.board_id and b.user_id=auth.uid()));
create policy vibe_threads_update on public.vibe_threads for update to authenticated using(created_by=auth.uid() and exists(select 1 from public.board_members b where b.board_id=vibe_threads.board_id and b.user_id=auth.uid())) with check(created_by=auth.uid() and exists(select 1 from public.board_members b where b.board_id=vibe_threads.board_id and b.user_id=auth.uid()));
create policy vibe_messages_read on public.vibe_messages for select to authenticated using(exists(select 1 from public.vibe_threads t where t.id=thread_id));
create policy vibe_messages_insert on public.vibe_messages for insert to authenticated with check(created_by=auth.uid() and exists(select 1 from public.vibe_threads t where t.id=thread_id and t.created_by=auth.uid()));
create policy vibe_messages_update on public.vibe_messages for update to authenticated using(created_by=auth.uid() and exists(select 1 from public.vibe_threads t where t.id=thread_id and t.created_by=auth.uid())) with check(created_by=auth.uid() and exists(select 1 from public.vibe_threads t where t.id=thread_id and t.created_by=auth.uid()));
grant select,insert,update on public.vibe_threads,public.vibe_messages to authenticated;
do $$ begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='vibe_threads') then alter publication supabase_realtime add table public.vibe_threads; end if;end $$;
commit;

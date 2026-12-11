begin;
create table if not exists public.model_consents (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  scopes text[] not null default array['model:invoke']::text[] check (scopes <@ array['model:invoke']::text[]),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.model_consents enable row level security;
create policy model_consents_read on public.model_consents for select to authenticated using (user_id=auth.uid());
create policy model_consents_insert on public.model_consents for insert to authenticated with check (user_id=auth.uid() and expires_at>now() and expires_at<=now()+interval '12 hours');
create policy model_consents_update on public.model_consents for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid() and expires_at>now() and expires_at<=now()+interval '12 hours');
create policy model_consents_delete on public.model_consents for delete to authenticated using (user_id=auth.uid());
grant select,insert,update,delete on public.model_consents to authenticated;

create table if not exists public.execution_runs (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  actor_id uuid not null default auth.uid() references auth.users(id),
  project_item text,
  kind text not null,
  title text not null check(char_length(title)<=400),
  status text not null default 'running' check(status in ('running','waiting_confirmation','completed','failed','stopped')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique(id,board_id)
);
create table if not exists public.execution_events (
  id bigint generated always as identity primary key,
  run_id uuid not null,
  board_id uuid not null,
  actor_id uuid not null default auth.uid() references auth.users(id),
  kind text not null,
  label text not null check(char_length(label)<=400),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key(run_id,board_id) references public.execution_runs(id,board_id) on delete cascade
);
create index if not exists execution_runs_board_idx on public.execution_runs(board_id,created_at desc);
create index if not exists execution_events_run_idx on public.execution_events(run_id,id);
alter table public.execution_runs enable row level security;
alter table public.execution_events enable row level security;
create policy execution_runs_read on public.execution_runs for select to authenticated using (public.is_board_member(board_id));
create policy execution_runs_insert on public.execution_runs for insert to authenticated with check (actor_id=auth.uid() and public.is_board_member(board_id));
create policy execution_runs_update on public.execution_runs for update to authenticated using(actor_id=auth.uid() and public.is_board_member(board_id)) with check(actor_id=auth.uid() and public.is_board_member(board_id));
create policy execution_events_read on public.execution_events for select to authenticated using(public.is_board_member(board_id));
create policy execution_events_insert on public.execution_events for insert to authenticated with check(actor_id=auth.uid() and public.is_board_member(board_id) and exists(select 1 from public.execution_runs r where r.id=execution_events.run_id and r.board_id=execution_events.board_id and r.actor_id=auth.uid()));
grant select,insert,update on public.execution_runs to authenticated;
grant select,insert on public.execution_events to authenticated;
grant usage,select on sequence public.execution_events_id_seq to authenticated;
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='execution_events') then alter publication supabase_realtime add table public.execution_events; end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='execution_runs') then alter publication supabase_realtime add table public.execution_runs; end if;
  end if;
end $$;
commit;

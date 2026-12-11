alter table public.vibe_threads add column if not exists model_route jsonb;
alter table public.vibe_threads drop constraint if exists vibe_thread_model_route;
alter table public.vibe_threads add constraint vibe_thread_model_route check(model_route is null or (jsonb_typeof(model_route)='object' and length(model_route->>'provider') between 1 and 100 and length(model_route->>'model') between 1 and 200));
drop policy if exists vibe_threads_delete on public.vibe_threads;
create policy vibe_threads_delete on public.vibe_threads for delete to authenticated using(created_by=auth.uid() and exists(select 1 from public.board_members b where b.board_id=vibe_threads.board_id and b.user_id=auth.uid()));
grant delete on public.vibe_threads to authenticated;

begin;
-- TRUNCATE bypasses row-level security. Maintenance remains with the database owner.
revoke truncate,references,trigger on all tables in schema public from anon,authenticated;
alter default privileges in schema public revoke truncate,references,trigger on tables from anon,authenticated;
revoke update,delete on public.workspace_audit,public.workspace_model_runs,public.workspace_model_feedback from anon,authenticated;
revoke all on public.workspace_integrations from anon,authenticated;
grant select(board_id,kind,config,updated_at) on public.workspace_integrations to authenticated;
commit;

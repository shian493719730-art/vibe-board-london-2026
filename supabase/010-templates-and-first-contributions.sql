begin;
create table public.workspace_templates(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,org_id uuid references public.workspace_orgs(id) on delete cascade,name text not null,description text,doc jsonb not null,created_by uuid not null references public.profiles(id),created_at timestamptz not null default now());
alter table public.workspace_templates enable row level security;create policy template_read on public.workspace_templates for select to authenticated using(public.is_board_member(board_id) or public.workspace_org_member(org_id));grant select on public.workspace_templates to authenticated;
create function public.save_workspace_template(p_board uuid,p_org uuid,p_name text,p_description text,p_doc jsonb) returns uuid language plpgsql security definer set search_path=public as $$declare tid uuid;begin
 if public.board_role(p_board) is distinct from 'owner' then raise exception 'Board owner required';end if;if p_org is not null and not public.workspace_org_admin(p_org) then raise exception 'Organization administrator required';end if;
 if length(trim(p_name)) not between 1 and 120 or octet_length(p_doc::text)>150000 or jsonb_typeof(p_doc->'items') is distinct from 'array' then raise exception 'Invalid template';end if;
 if exists(select 1 from jsonb_array_elements(p_doc->'items') i where i->>'type' is distinct from 'project' or coalesce(jsonb_array_length(i->'outputs'),0)>0 or coalesce(jsonb_array_length(i->'attachments'),0)>0 or coalesce(jsonb_array_length(i->'conversation'),0)>0 or exists(select 1 from jsonb_array_elements(coalesce(i->'members','[]')) m where m->>'kind' is distinct from 'ai')) then raise exception 'Remove outputs, attachments, people and conversations from the template';end if;
 insert into workspace_templates(board_id,org_id,name,description,doc,created_by) values(p_board,p_org,trim(p_name),left(p_description,500),p_doc,auth.uid()) returning id into tid;return tid;end $$;
create table public.workspace_first_tasks(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,project_item text,title text not null check(length(title) between 1 and 160),instruction text not null check(length(instruction) between 1 and 4000),minutes integer not null check(minutes between 1 and 15),reviewer_id uuid not null references public.profiles(id),created_by uuid not null references public.profiles(id),claimed_by uuid references public.profiles(id),claim_until timestamptz,status text not null default 'open' check(status in ('open','claimed','submitted','accepted','returned')),submission text,feedback text,created_at timestamptz not null default now(),submitted_at timestamptz,decided_at timestamptz);
alter table public.workspace_first_tasks enable row level security;create policy first_task_read on public.workspace_first_tasks for select to authenticated using(public.is_board_member(board_id));grant select on public.workspace_first_tasks to authenticated;
create function public.first_task_action(p_board uuid,p_action text,p_task uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path=public as $$declare r workspace_first_tasks;recipient uuid;begin
 if not public.is_board_member(p_board) then raise exception 'Board membership required';end if;
 if p_action='create' then
  if not public.can_edit_board(p_board) then raise exception 'Editor required';end if;
  if not exists(select 1 from board_members where board_id=p_board and user_id=(p_data->>'reviewer_id')::uuid and role in ('owner','editor')) then raise exception 'Select a human editor to confirm the contribution';end if;
  if p_data->>'project_item' is not null and not exists(select 1 from boards b,jsonb_array_elements(b.doc->'items') i where b.id=p_board and i->>'id'=p_data->>'project_item' and i->>'type'='project') then raise exception 'Publish the project before creating a first task';end if;
  insert into workspace_first_tasks(board_id,project_item,title,instruction,minutes,reviewer_id,created_by) values(p_board,p_data->>'project_item',p_data->>'title',p_data->>'instruction',(p_data->>'minutes')::integer,(p_data->>'reviewer_id')::uuid,auth.uid()) returning * into r;return to_jsonb(r);
 end if;
 select * into r from workspace_first_tasks where id=p_task and board_id=p_board for update;if r.id is null then raise exception 'Task not found';end if;
 if p_action='claim' then
  if r.reviewer_id=auth.uid() then raise exception 'Choose a task confirmed by another teammate';end if;
  if r.status in ('submitted','accepted') or (r.status='claimed' and r.claim_until>now() and r.claimed_by<>auth.uid()) then raise exception 'Task is already held or awaiting review';end if;
  update workspace_first_tasks set status='claimed',claimed_by=auth.uid(),claim_until=now()+interval '24 hours' where id=p_task returning * into r;
 elsif p_action='submit' then
  if r.claimed_by is distinct from auth.uid() or r.claim_until<now() or r.status not in ('claimed','returned') then raise exception 'Claim this task before submitting';end if;
  if length(trim(p_data->>'submission')) not between 1 and 8000 then raise exception 'Write your contribution';end if;
  update workspace_first_tasks set status='submitted',submission=p_data->>'submission',submitted_at=now() where id=p_task returning * into r;recipient=r.reviewer_id;
 elsif p_action in ('accept','return') then
  if r.status<>'submitted' or r.reviewer_id<>auth.uid() or not public.can_edit_board(p_board) then raise exception 'The designated reviewer must confirm a submitted contribution';end if;
  update workspace_first_tasks set status=case when p_action='accept' then 'accepted' else 'returned' end,feedback=left(p_data->>'feedback',2000),decided_at=now() where id=p_task returning * into r;recipient=r.claimed_by;
 else raise exception 'Unsupported first-task action';end if;
 if recipient is not null then insert into workspace_notifications(board_id,recipient_id,actor_id,kind,reference_id,body) values(p_board,recipient,auth.uid(),'first_contribution',r.id::text,case when r.status='accepted' then 'First contribution confirmed: ' when r.status='returned' then 'Contribution needs another pass: ' else 'Contribution ready for review: ' end||r.title);end if;return to_jsonb(r);end $$;
revoke all on function public.save_workspace_template(uuid,uuid,text,text,jsonb),public.first_task_action(uuid,text,uuid,jsonb) from public;grant execute on function public.save_workspace_template(uuid,uuid,text,text,jsonb),public.first_task_action(uuid,text,uuid,jsonb) to authenticated;
alter publication supabase_realtime add table public.workspace_first_tasks;
commit;

begin;
create table public.workspace_notifications(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,recipient_id uuid not null references public.profiles(id),actor_id uuid not null references public.profiles(id),kind text not null,reference_id text,body text not null check(length(body)<=2000),read_at timestamptz,created_at timestamptz not null default now());
create table public.workspace_questions(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,project_item text,recipient_id uuid not null references public.profiles(id),asked_by uuid not null references public.profiles(id),body text not null check(length(body) between 1 and 6000),answer text,answered_by uuid references public.profiles(id),answered_at timestamptz,created_at timestamptz not null default now());
create table public.workspace_quizzes(id uuid primary key default gen_random_uuid(),board_id uuid not null references public.boards(id) on delete cascade,created_by uuid not null references public.profiles(id),questions jsonb not null check(jsonb_array_length(questions)=5),created_at timestamptz not null default now());
create table public.workspace_onboarding(board_id uuid not null references public.boards(id) on delete cascade,user_id uuid not null references public.profiles(id),quiz_id uuid not null references public.workspace_quizzes(id) on delete cascade,answers jsonb not null,score integer not null check(score between 0 and 5),completed_at timestamptz not null default now(),primary key(board_id,user_id,quiz_id));
alter table public.workspace_notifications enable row level security;alter table public.workspace_questions enable row level security;alter table public.workspace_quizzes enable row level security;alter table public.workspace_onboarding enable row level security;
create policy notification_read on public.workspace_notifications for select to authenticated using(recipient_id=auth.uid() and public.is_board_member(board_id));
create policy question_read on public.workspace_questions for select to authenticated using(public.is_board_member(board_id));
create policy quiz_read on public.workspace_quizzes for select to authenticated using(public.is_board_member(board_id));
create policy quiz_create on public.workspace_quizzes for insert to authenticated with check(created_by=auth.uid() and public.is_board_member(board_id));
create policy onboarding_read on public.workspace_onboarding for select to authenticated using(public.is_board_member(board_id) and (user_id=auth.uid() or public.board_role(board_id)='owner'));
grant select on public.workspace_notifications,public.workspace_questions,public.workspace_onboarding to authenticated;grant select,insert on public.workspace_quizzes to authenticated;
create function public.notify_member(p_board uuid,p_recipient uuid,p_kind text,p_reference text,p_body text) returns jsonb language plpgsql security definer set search_path=public as $$ declare r public.workspace_notifications;begin
 if not public.is_board_member(p_board) or not exists(select 1 from board_members where board_id=p_board and user_id=p_recipient) then raise exception 'Board membership required';end if;
 if p_kind not in ('mention','question','answer','handover','health') then raise exception 'Unsupported notification';end if;
 insert into workspace_notifications(board_id,recipient_id,actor_id,kind,reference_id,body) values(p_board,p_recipient,auth.uid(),p_kind,left(p_reference,160),left(p_body,2000)) returning * into r;return to_jsonb(r);end $$;
create function public.mark_notification_read(p_id uuid) returns void language plpgsql security definer set search_path=public as $$ begin update workspace_notifications set read_at=now() where id=p_id and recipient_id=auth.uid() and public.is_board_member(board_id);end $$;
create function public.ask_team_member(p_board uuid,p_project text,p_recipient uuid,p_body text) returns jsonb language plpgsql security definer set search_path=public as $$ declare q public.workspace_questions;begin
 if not public.can_edit_board(p_board) then raise exception 'Editor access required';end if;
 if p_project is not null and not exists(select 1 from boards b,jsonb_array_elements(b.doc->'items') i where b.id=p_board and i->>'id'=p_project and i->>'type'='project') then raise exception 'Project not published';end if;
 if not exists(select 1 from board_members where board_id=p_board and user_id=p_recipient) then raise exception 'Recipient is not a member';end if;
 insert into workspace_questions(board_id,project_item,recipient_id,asked_by,body) values(p_board,p_project,p_recipient,auth.uid(),p_body) returning * into q;
 perform public.notify_member(p_board,p_recipient,'question',q.id::text,p_body);return to_jsonb(q);end $$;
create function public.answer_team_question(p_id uuid,p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$ declare q public.workspace_questions;d public.discussions;begin
 select * into q from workspace_questions where id=p_id for update;
 if q.id is null or not public.is_board_member(q.board_id) or (q.recipient_id<>auth.uid() and public.board_role(q.board_id)<>'owner') then raise exception 'Question recipient or owner required';end if;
 if length(trim(p_answer)) not between 1 and 12000 or q.answer is not null then raise exception 'A nonempty answer is required; answered questions are immutable';end if;
 update workspace_questions set answer=p_answer,answered_by=auth.uid(),answered_at=now() where id=p_id returning * into q;
 insert into discussions(board_id,project_item,kind,body,author_id) values(q.board_id,q.project_item,'comment',left('[Question '||q.id||'] '||q.body||E'\n[Answer] '||p_answer,4000),auth.uid()) returning * into d;
 perform public.notify_member(q.board_id,q.asked_by,'answer',q.id::text,'An answer is ready: '||left(q.body,150));return jsonb_build_object('question',to_jsonb(q),'discussion',to_jsonb(d));end $$;
create function public.submit_onboarding_quiz(p_quiz uuid,p_answers jsonb) returns jsonb language plpgsql security definer set search_path=public as $$ declare q public.workspace_quizzes;i integer;score integer=0;begin
 select * into q from workspace_quizzes where id=p_quiz;if q.id is null or not public.is_board_member(q.board_id) then raise exception 'Board membership required';end if;
 if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>5 then raise exception 'Answer all five questions';end if;
 for i in 0..4 loop if (p_answers->>i)::integer not between 0 and 3 then raise exception 'Invalid answer';end if;if p_answers->>i=q.questions->i->>'correct' then score=score+1;end if;end loop;
 insert into workspace_onboarding(board_id,user_id,quiz_id,answers,score) values(q.board_id,auth.uid(),p_quiz,p_answers,score) on conflict(board_id,user_id,quiz_id) do update set answers=excluded.answers,score=excluded.score,completed_at=now();return jsonb_build_object('score',score,'total',5,'questions',q.questions);end $$;
revoke all on function public.notify_member(uuid,uuid,text,text,text),public.mark_notification_read(uuid),public.ask_team_member(uuid,text,uuid,text),public.answer_team_question(uuid,text),public.submit_onboarding_quiz(uuid,jsonb) from public;
grant execute on function public.notify_member(uuid,uuid,text,text,text),public.mark_notification_read(uuid),public.ask_team_member(uuid,text,uuid,text),public.answer_team_question(uuid,text),public.submit_onboarding_quiz(uuid,jsonb) to authenticated;
alter publication supabase_realtime add table public.workspace_notifications,public.workspace_questions,public.workspace_onboarding;
commit;

begin;
create or replace function public.workspace_runtime(p_board uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare b workspace_board_policy;o workspace_org_policy;begin
 if not public.is_board_member(p_board) then raise exception 'Board membership required';end if;select * into b from workspace_board_policy where board_id=p_board;select * into o from workspace_org_policy where org_id=b.org_id;
 return jsonb_build_object('boardPolicy',coalesce(b.policy,'{}'),'orgPolicy',coalesce(o.policy,'{}'),'orgId',b.org_id,'policyRevision',md5(coalesce(b.policy,'{}')::text||coalesce(o.policy,'{}')::text),'runs',coalesce((select jsonb_agg(r) from(select * from workspace_model_runs where board_id=p_board order by created_at desc limit 100) r),'[]'),'feedback',coalesce((select jsonb_agg(f) from(select * from workspace_model_feedback where board_id=p_board order by created_at desc limit 100) f),'[]'),
 'dayUsedMicrousd',(select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) from workspace_model_runs where board_id=p_board and created_at>=date_trunc('day',now())),
 'orgDayUsedMicrousd',(select coalesce(sum(coalesce(actual_microusd,reserved_microusd)),0) from workspace_model_runs where org_id=b.org_id and created_at>=date_trunc('day',now())),
 'roleDayUsedMicrousd',coalesce((select jsonb_object_agg(task,total) from(select task,sum(coalesce(actual_microusd,reserved_microusd)) total from workspace_model_runs where board_id=p_board and created_at>=date_trunc('day',now()) group by task) x),'{}'),
 'orgRoleDayUsedMicrousd',coalesce((select jsonb_object_agg(task,total) from(select task,sum(coalesce(actual_microusd,reserved_microusd)) total from workspace_model_runs where org_id=b.org_id and created_at>=date_trunc('day',now()) group by task) x),'{}'));
 end $$;
commit;

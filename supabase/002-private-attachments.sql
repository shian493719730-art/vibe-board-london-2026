begin;
-- Access follows board membership, including files uploaded by a former editor.
create or replace function relay_private.can_upload_attachment(board_ref text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (
  not exists(select 1 from public.relay_office_boards b where b.id::text=board_ref)
  or exists(select 1 from public.relay_office_boards b where b.id::text=board_ref and
   (b.owner_id=auth.uid() or exists(select 1 from relay_private.team_members m where m.board_id=b.id and m.member_id=auth.uid() and m.role='editor')))
 )
$$;

create or replace function relay_private.can_read_attachment(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.relay_office_boards b
  where b.id::text=split_part(object_name,'/',2)
   and (b.owner_id=auth.uid() or exists(select 1 from relay_private.team_members m where m.board_id=b.id and m.member_id=auth.uid()))
   and b.data->'files' @> jsonb_build_array(jsonb_build_object('cloudPath',object_name)))
$$;

create or replace function relay_private.attachment_unreferenced(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.relay_office_boards b where b.data->'files' @> jsonb_build_array(jsonb_build_object('cloudPath',object_name)))
$$;
revoke all on function relay_private.can_upload_attachment(text),relay_private.can_read_attachment(text),relay_private.attachment_unreferenced(text) from public,anon,authenticated;
grant execute on function relay_private.can_upload_attachment(text),relay_private.can_read_attachment(text),relay_private.attachment_unreferenced(text) to authenticated;

drop policy if exists relay_office_private on storage.objects;
drop policy if exists relay_team_read_files on storage.objects;
drop policy if exists relay_attachment_read on storage.objects;
drop policy if exists relay_attachment_upload on storage.objects;
drop policy if exists relay_attachment_cleanup on storage.objects;
create policy relay_attachment_read on storage.objects for select to authenticated
 using(bucket_id='relay-office-files' and (relay_private.can_read_attachment(name) or (
  split_part(name,'/',1)=(select auth.uid())::text
  and relay_private.can_upload_attachment(split_part(name,'/',2))
  and relay_private.attachment_unreferenced(name)
 )));
create policy relay_attachment_upload on storage.objects for insert to authenticated
 with check(bucket_id='relay-office-files' and split_part(name,'/',1)=(select auth.uid())::text
  and split_part(name,'/',2) ~ '^[0-9a-fA-F-]{36}$' and relay_private.can_upload_attachment(split_part(name,'/',2)));
create policy relay_attachment_cleanup on storage.objects for delete to authenticated
 using(bucket_id='relay-office-files' and split_part(name,'/',1)=(select auth.uid())::text
  and relay_private.can_upload_attachment(split_part(name,'/',2)) and relay_private.attachment_unreferenced(name));
commit;
notify pgrst,'reload schema';

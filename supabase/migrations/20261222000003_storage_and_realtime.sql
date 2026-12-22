-- JB Farms Leave Management — Storage Buckets, Storage RLS, and Realtime

-- 1. Storage buckets: private leave-documents + public avatars
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('leave-documents', 'leave-documents', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']::text[]),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']::text[])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Helper: can caller access a document stored under "<profile_id>/<filename>"?
create or replace function public.can_access_leave_doc(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_owner_text text;
  v_owner_id bigint;
begin
  v_owner_text := split_part(coalesce(p_object_name, ''), '/', 1);
  if v_owner_text !~ '^[0-9]+$' then
    return false;
  end if;
  v_owner_id := v_owner_text::bigint;
  return public.can_manage_target(v_owner_id);
end;
$$;

-- Storage policies for leave-documents
drop policy if exists "leave_docs_select" on storage.objects;
create policy "leave_docs_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'leave-documents' and public.can_access_leave_doc(name));

drop policy if exists "leave_docs_insert" on storage.objects;
create policy "leave_docs_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'leave-documents' and public.can_access_leave_doc(name));

drop policy if exists "leave_docs_delete" on storage.objects;
create policy "leave_docs_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'leave-documents' and public.can_access_leave_doc(name));

-- Storage policies for avatars
drop policy if exists "avatars_select" on storage.objects;
create policy "avatars_select" on storage.objects
  for select to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_insert" on storage.objects;
create policy "avatars_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      split_part(name, '/', 1) = public.current_profile_id()::text
      or public.is_org_admin()
    )
  );

drop policy if exists "avatars_update" on storage.objects;
create policy "avatars_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      split_part(name, '/', 1) = public.current_profile_id()::text
      or public.is_org_admin()
    )
  );

drop policy if exists "avatars_delete" on storage.objects;
create policy "avatars_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      split_part(name, '/', 1) = public.current_profile_id()::text
      or public.is_org_admin()
    )
  );

-- 2. Enable Supabase Realtime for live cross-device sync
do $$
declare
  v_tbl text;
  v_tables text[] := array[
    'departments', 'profiles', 'leave_types', 'holidays',
    'entitlements', 'leaves', 'notifications', 'audit_log', 'app_settings'
  ];
begin
  foreach v_tbl in array v_tables loop
    if not exists (
      select 1
        from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end;
$$;

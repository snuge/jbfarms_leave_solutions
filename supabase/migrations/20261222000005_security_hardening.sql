-- JB Farms Leave Management — Security Hardening
-- 1. Validate avatar storage path ownership in update_my_photo_rpc (prevents external URL injection).
-- 2. Restrict leave-documents DELETE policy to file owner and HR Manager / GM only.

create or replace function public.update_my_photo_rpc(p_photo_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me_id bigint;
  v_clean text := trim(coalesce(p_photo_path, ''));
begin
  v_me_id := public.current_profile_id();
  if v_me_id is null then
    raise exception 'Authentication required';
  end if;

  if v_clean = '' then
    update public.profiles
       set photo_path = null
     where id = v_me_id;
    return;
  end if;

  if v_clean ~ '^[a-zA-Z]+:' or position('..' in v_clean) > 0 or v_clean !~ '^[0-9]+/[A-Za-z0-9._-]+$' then
    raise exception 'Invalid avatar storage path';
  end if;

  if split_part(v_clean, '/', 1) <> v_me_id::text then
    raise exception 'Avatar path must belong to the signed-in user';
  end if;

  update public.profiles
     set photo_path = v_clean
   where id = v_me_id;
end;
$$;

drop policy if exists "leave_docs_delete" on storage.objects;
create policy "leave_docs_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'leave-documents'
    and (
      split_part(name, '/', 1) = public.current_profile_id()::text
      or public.is_hr_manager_or_gm()
    )
  );

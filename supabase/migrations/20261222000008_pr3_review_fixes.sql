-- PR #3 review hardening:
-- 1. Add 'processing' state to email_outbox for atomic webhook/batch row claiming.
-- 2. Enforce consistent approver-only delegation rules in resolve_step_approver, can_view_profile, can_view_leave_row, and can_access_leave_doc.
-- 3. Wire app_settings.policy_config.enforce_eligibility into submit_leave_rpc and edit_leave_rpc.

alter table public.email_outbox
  drop constraint if exists email_outbox_status_check;

alter table public.email_outbox
  add constraint email_outbox_status_check
  check (status in ('queued', 'processing', 'sent', 'dry_run', 'skipped', 'failed'));

create or replace function public.resolve_step_approver(p_applicant_id bigint, p_step text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_app public.profiles;
  v_res bigint;
  v_delegate bigint;
begin
  select * into v_app from public.profiles where id = p_applicant_id;
  if v_app.id is null or p_step is null then
    return null;
  end if;

  if p_step = 'SUPERVISOR' then
    select id into v_res
      from public.profiles
     where id = v_app.supervisor_id
       and active = true
       and id <> v_app.id
     limit 1;
  elsif p_step = 'MANAGER' then
    select id into v_res
      from public.profiles
     where active = true
       and role = 'MANAGER'
       and is_gm = false
       and dept = v_app.dept
       and id <> v_app.id
     order by id
     limit 1;
  elsif p_step = 'HR_MANAGER' then
    select id into v_res
      from public.profiles
     where active = true
       and role = 'HR_MANAGER'
       and id <> v_app.id
     order by id
     limit 1;
  elsif p_step = 'GM' then
    select id into v_res
      from public.profiles
     where active = true
       and is_gm = true
       and id <> v_app.id
     order by id
     limit 1;
  end if;

  if v_res is null then
    return null;
  end if;

  -- Check for an active acting approver delegation (approver roles only, matching upsert_delegation_rpc)
  select d.delegate_id into v_delegate
    from public.approver_delegations d
    join public.profiles p on p.id = d.delegate_id
   where d.delegator_id = v_res
     and d.active = true
     and d.start_date <= current_date
     and d.end_date >= current_date
     and p.active = true
     and (p.is_gm = true or p.role in ('SUPERVISOR', 'MANAGER', 'HR_MANAGER'))
     and d.delegate_id <> v_app.id
   order by d.id desc
   limit 1;

  return coalesce(v_delegate, v_res);
end;
$$;

create or replace function public.can_view_profile(p_target_id bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me public.profiles;
  v_target public.profiles;
begin
  select * into v_me from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_me.id is null then return false; end if;
  if v_me.id = p_target_id then return true; end if;
  if v_me.is_gm or v_me.role in ('HR_MANAGER', 'HR_OFFICER') then return true; end if;

  select * into v_target from public.profiles where id = p_target_id;
  if v_target.id is null then return false; end if;

  if v_target.dept = v_me.dept then return true; end if;
  if v_target.id = v_me.supervisor_id then return true; end if;
  if v_target.supervisor_id = v_me.id then return true; end if;
  if v_target.role = 'HR_MANAGER' or v_target.is_gm then return true; end if;

  -- Acting approver delegates can view profiles of staff in their active delegator's scope
  if (v_me.is_gm or v_me.role in ('SUPERVISOR', 'MANAGER', 'HR_MANAGER')) and exists (
    select 1
      from public.approver_delegations d
      join public.profiles del on del.id = d.delegator_id
     where d.delegate_id = v_me.id
       and d.active = true
       and del.active = true
       and d.start_date <= current_date
       and d.end_date >= current_date
       and (
         del.is_gm
         or del.role = 'HR_MANAGER'
         or (del.role = 'MANAGER' and v_target.dept = del.dept)
         or (del.role = 'SUPERVISOR' and v_target.supervisor_id = del.id)
       )
  ) then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.can_view_leave_row(p_leave_user_id bigint, p_status text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me public.profiles;
  v_target public.profiles;
begin
  select * into v_me from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_me.id is null then return false; end if;
  if v_me.id = p_leave_user_id then return true; end if;
  if v_me.is_gm or v_me.role in ('HR_MANAGER', 'HR_OFFICER') then return true; end if;

  select * into v_target from public.profiles where id = p_leave_user_id;
  if v_target.id is null then return false; end if;

  if v_me.role = 'MANAGER' and not v_me.is_gm and v_target.dept = v_me.dept then return true; end if;
  if v_me.role = 'SUPERVISOR' and v_target.supervisor_id = v_me.id then return true; end if;
  if p_status = 'Approved' and v_target.dept = v_me.dept then return true; end if;

  -- Acting approver delegates can view pending leaves in their active delegator's scope
  if p_status = 'Pending'
     and (v_me.is_gm or v_me.role in ('SUPERVISOR', 'MANAGER', 'HR_MANAGER'))
     and exists (
    select 1
      from public.approver_delegations d
      join public.profiles del on del.id = d.delegator_id
     where d.delegate_id = v_me.id
       and d.active = true
       and del.active = true
       and d.start_date <= current_date
       and d.end_date >= current_date
       and (
         del.is_gm
         or del.role = 'HR_MANAGER'
         or (del.role = 'MANAGER' and v_target.dept = del.dept)
         or (del.role = 'SUPERVISOR' and v_target.supervisor_id = del.id)
       )
  ) then
    return true;
  end if;

  return false;
end;
$$;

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
  v_me public.profiles;
  v_owner public.profiles;
begin
  v_owner_text := split_part(coalesce(p_object_name, ''), '/', 1);
  if v_owner_text !~ '^[0-9]+$' then
    return false;
  end if;
  v_owner_id := v_owner_text::bigint;

  if public.can_manage_target(v_owner_id) then
    return true;
  end if;

  -- Also allow an active acting delegate covering an approver with scope over this owner's pending leave
  select * into v_me from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_me.id is null or not (v_me.is_gm or v_me.role in ('SUPERVISOR', 'MANAGER', 'HR_MANAGER')) then
    return false;
  end if;

  select * into v_owner from public.profiles where id = v_owner_id;
  if v_owner.id is null then
    return false;
  end if;

  return exists (
    select 1
      from public.approver_delegations d
      join public.profiles del on del.id = d.delegator_id
     where d.delegate_id = v_me.id
       and d.active = true
       and del.active = true
       and d.start_date <= current_date
       and d.end_date >= current_date
       and (
         del.is_gm
         or del.role = 'HR_MANAGER'
         or (del.role = 'MANAGER' and v_owner.dept = del.dept)
         or (del.role = 'SUPERVISOR' and v_owner.supervisor_id = del.id)
       )
  ) and exists (
    select 1 from public.leaves l where l.user_id = v_owner_id and l.status = 'Pending'
  );
end;
$$;

create or replace function public.submit_leave_rpc(
  p_user_id bigint,
  p_type text,
  p_start date,
  p_end date,
  p_reason text,
  p_doc_name text default '',
  p_doc_path text default '',
  p_relief_officer_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_emp public.profiles;
  v_lt public.leave_types;
  v_enforce_elig boolean := true;
  v_wd int;
  v_year int;
  v_ent int;
  v_used int;
  v_pend int;
  v_avail int;
  v_annual_ent int;
  v_annual_used int;
  v_chain text[];
  v_stage int := 0;
  v_trail jsonb := '[]'::jsonb;
  v_approver_id bigint;
  v_approver public.profiles;
  v_leave_id bigint;
  v_period text;
begin
  select * into v_actor from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_actor.id is null then
    return jsonb_build_object('ok', false, 'message', 'Authentication required.');
  end if;

  if not public.can_manage_target(p_user_id) then
    return jsonb_build_object('ok', false, 'message', 'You cannot submit leave for this employee.');
  end if;

  select * into v_emp from public.profiles where id = p_user_id and active = true;
  if v_emp.id is null then
    return jsonb_build_object('ok', false, 'message', 'Employee account not found or inactive.');
  end if;

  if p_relief_officer_id is not null then
    if p_relief_officer_id = v_emp.id then
      return jsonb_build_object('ok', false, 'message', 'Relief officer cannot be the applicant.');
    end if;
    if not exists (select 1 from public.profiles where id = p_relief_officer_id and active = true) then
      return jsonb_build_object('ok', false, 'message', 'Selected relief officer is not an active staff member.');
    end if;
  end if;

  if p_end < p_start then
    return jsonb_build_object('ok', false, 'message', 'End date must be on or after start date.');
  end if;

  select * into v_lt from public.leave_types where name = p_type and active = true;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Selected leave type is not active.');
  end if;

  select coalesce((value->>'enforce_eligibility')::boolean, true)
    into v_enforce_elig
    from public.app_settings
   where key = 'policy_config';
  v_enforce_elig := coalesce(v_enforce_elig, true);

  if v_enforce_elig and not (v_emp.gender = any(v_lt.eligible_genders)) then
    return jsonb_build_object('ok', false, 'message',
      case when v_lt.key = 'maternity' then 'Maternity leave applies to female employees.'
           else 'You are not eligible for ' || v_lt.name || '.' end
    );
  end if;

  if v_lt.doc_required and coalesce(trim(p_doc_name), '') = '' then
    return jsonb_build_object('ok', false, 'message', v_lt.name || ' requires a supporting document.');
  end if;

  v_wd := public.working_days_between(p_start, p_end, v_emp.dept);
  if v_wd <= 0 then
    return jsonb_build_object('ok', false, 'message', 'This period has no working days (off-days/holidays only).');
  end if;

  if exists (
    select 1 from public.leaves l
     where l.user_id = v_emp.id
       and l.status in ('Pending', 'Approved')
       and not (p_end < l.start_date or p_start > l.end_date)
  ) then
    return jsonb_build_object('ok', false, 'message', 'These dates overlap an existing pending or approved request.');
  end if;

  v_year := extract(year from p_start)::int;

  if v_enforce_elig and v_lt.key = 'casual' and v_emp.employment_status in ('Confirmed', 'Permanent') then
    v_annual_ent := public.entitlement_for_year(v_emp.id, 'Annual Leave', v_year);
    v_annual_used := public.used_days_for_year(v_emp.id, 'Annual Leave', 'Approved', v_year);
    if v_annual_ent - v_annual_used > 0 then
      return jsonb_build_object('ok', false, 'message', 'Available once your annual leave is used up.');
    end if;
  end if;

  v_ent := public.entitlement_for_year(v_emp.id, v_lt.name, v_year);
  v_used := public.used_days_for_year(v_emp.id, v_lt.name, 'Approved', v_year);
  v_pend := public.used_days_for_year(v_emp.id, v_lt.name, 'Pending', v_year);
  v_avail := greatest(0, v_ent - v_used - v_pend);

  if v_wd > v_avail then
    return jsonb_build_object('ok', false, 'message', 'Not enough balance. Available: ' || v_avail || ' day(s), requested: ' || v_wd || '.');
  end if;

  v_chain := public.chain_for_role(v_emp.role);
  while v_stage < coalesce(array_length(v_chain, 1), 0) loop
    v_approver_id := public.resolve_step_approver(v_emp.id, v_chain[v_stage + 1]);
    exit when v_approver_id is not null and v_approver_id <> v_emp.id;
    v_trail := v_trail || jsonb_build_array(jsonb_build_object(
      'step', v_chain[v_stage + 1],
      'userId', null,
      'name', '(vacant)',
      'title', '',
      'action', 'Skipped',
      'at', current_date::text,
      'comment', 'No valid approver; skipped'
    ));
    v_stage := v_stage + 1;
  end loop;

  if v_stage >= coalesce(array_length(v_chain, 1), 0) then
    return jsonb_build_object('ok', false, 'message', 'No active approver is configured for your chain. Please contact HR.');
  end if;

  insert into public.leaves (
    user_id, type, start_date, end_date, reason, submit_date, status,
    doc_name, doc_path, relief_officer_id, chain, stage, trail
  ) values (
    v_emp.id, v_lt.name, p_start, p_end, coalesce(nullif(trim(p_reason), ''), '—'),
    current_date, 'Pending',
    coalesce(trim(p_doc_name), ''), coalesce(trim(p_doc_path), ''),
    p_relief_officer_id, v_chain, v_stage, v_trail
  )
  returning id into v_leave_id;

  v_period := public.format_period(p_start, p_end);
  select * into v_approver from public.profiles where id = v_approver_id;

  if v_approver.id is not null then
    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_approver.id,
      'New leave request',
      v_emp.name || ' applied for ' || v_lt.name || ' ' || v_period || '. Awaiting your approval.',
      current_date,
      false,
      jsonb_build_object('view', 'approvals', 'leaveId', v_leave_id),
      jsonb_build_object('id', v_emp.id, 'name', v_emp.name, 'title', v_emp.title)
    );
  end if;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (
    v_actor.id,
    v_actor.name,
    case when v_actor.id = v_emp.id
      then 'Submitted leave #' || v_leave_id || ' (' || v_lt.name || ')' || case when coalesce(trim(p_doc_name), '') <> '' then ' with document ' || trim(p_doc_name) else '' end
      else 'Created leave #' || v_leave_id || ' for ' || v_emp.name || ' (' || v_lt.name || ')' end,
    'leave:' || v_leave_id,
    v_emp.dept
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_leave_id,
    'message', 'Application submitted as Pending. Your approver has been notified.'
  );
end;
$$;

create or replace function public.edit_leave_rpc(
  p_leave_id bigint,
  p_type text,
  p_start date,
  p_end date,
  p_reason text,
  p_doc_name text default null,
  p_doc_path text default null,
  p_relief_officer_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_leave public.leaves;
  v_emp public.profiles;
  v_lt public.leave_types;
  v_enforce_elig boolean := true;
  v_doc_name text;
  v_doc_path text;
  v_wd int;
  v_year int;
  v_ent int;
  v_used int;
  v_pend int;
  v_avail int;
  v_annual_ent int;
  v_annual_used int;
begin
  select * into v_actor from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_actor.id is null then
    return jsonb_build_object('ok', false, 'message', 'Authentication required.');
  end if;

  select * into v_leave from public.leaves where id = p_leave_id for update;
  if v_leave.id is null then
    return jsonb_build_object('ok', false, 'message', 'Request not found.');
  end if;

  if v_leave.status <> 'Pending' then
    return jsonb_build_object('ok', false, 'message', 'Only pending requests can be edited.');
  end if;

  if v_leave.user_id <> v_actor.id and not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'You cannot edit this request.');
  end if;

  select * into v_emp from public.profiles where id = v_leave.user_id;

  if p_relief_officer_id is not null then
    if p_relief_officer_id = v_emp.id then
      return jsonb_build_object('ok', false, 'message', 'Relief officer cannot be the applicant.');
    end if;
    if not exists (select 1 from public.profiles where id = p_relief_officer_id and active = true) then
      return jsonb_build_object('ok', false, 'message', 'Selected relief officer is not an active staff member.');
    end if;
  end if;

  select * into v_lt from public.leave_types where name = p_type and active = true;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Selected leave type is not active.');
  end if;

  select coalesce((value->>'enforce_eligibility')::boolean, true)
    into v_enforce_elig
    from public.app_settings
   where key = 'policy_config';
  v_enforce_elig := coalesce(v_enforce_elig, true);

  if v_enforce_elig and not (v_emp.gender = any(v_lt.eligible_genders)) then
    return jsonb_build_object('ok', false, 'message', 'Employee is not eligible for ' || v_lt.name || '.');
  end if;

  v_doc_name := coalesce(p_doc_name, v_leave.doc_name);
  v_doc_path := coalesce(p_doc_path, v_leave.doc_path);

  if v_lt.doc_required and coalesce(trim(v_doc_name), '') = '' then
    return jsonb_build_object('ok', false, 'message', v_lt.name || ' requires a supporting document.');
  end if;

  if p_end < p_start then
    return jsonb_build_object('ok', false, 'message', 'End date must be on or after start date.');
  end if;

  v_wd := public.working_days_between(p_start, p_end, v_emp.dept);
  if v_wd <= 0 then
    return jsonb_build_object('ok', false, 'message', 'This period has no working days (off-days/holidays only).');
  end if;

  if exists (
    select 1 from public.leaves l
     where l.user_id = v_emp.id
       and l.id <> v_leave.id
       and l.status in ('Pending', 'Approved')
       and not (p_end < l.start_date or p_start > l.end_date)
  ) then
    return jsonb_build_object('ok', false, 'message', 'These dates overlap an existing pending or approved request.');
  end if;

  v_year := extract(year from p_start)::int;

  if v_enforce_elig and v_lt.key = 'casual' and v_emp.employment_status in ('Confirmed', 'Permanent') then
    v_annual_ent := public.entitlement_for_year(v_emp.id, 'Annual Leave', v_year);
    v_annual_used := public.used_days_for_year(v_emp.id, 'Annual Leave', 'Approved', v_year);
    if v_annual_ent - v_annual_used > 0 then
      return jsonb_build_object('ok', false, 'message', 'Available once your annual leave is used up.');
    end if;
  end if;

  v_ent := public.entitlement_for_year(v_emp.id, v_lt.name, v_year);
  v_used := public.used_days_for_year(v_emp.id, v_lt.name, 'Approved', v_year, v_leave.id);
  v_pend := public.used_days_for_year(v_emp.id, v_lt.name, 'Pending', v_year, v_leave.id);
  v_avail := greatest(0, v_ent - v_used - v_pend);

  if v_wd > v_avail then
    return jsonb_build_object('ok', false, 'message', 'Not enough balance. Available: ' || v_avail || ' day(s), requested: ' || v_wd || '.');
  end if;

  update public.leaves
     set type = v_lt.name,
         start_date = p_start,
         end_date = p_end,
         reason = coalesce(nullif(trim(p_reason), ''), '—'),
         doc_name = coalesce(trim(v_doc_name), ''),
         doc_path = coalesce(trim(v_doc_path), ''),
         relief_officer_id = p_relief_officer_id
   where id = v_leave.id;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Edited leave #' || v_leave.id, 'leave:' || v_leave.id, v_emp.dept);

  return jsonb_build_object('ok', true, 'message', 'Request updated.');
end;
$$;

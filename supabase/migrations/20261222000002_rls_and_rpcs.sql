-- JB Farms Leave Management — RLS Policies, Helpers, and Transactional Workflow RPCs

-- ============================================================
-- 1. Auth & Role Helper Functions (SECURITY DEFINER to avoid RLS recursion)
-- ============================================================

create or replace function public.current_profile_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select id
    from public.profiles
   where auth_user_id = auth.uid()
     and active = true
   limit 1;
$$;

create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select *
    from public.profiles
   where auth_user_id = auth.uid()
     and active = true
   limit 1;
$$;

create or replace function public.is_org_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles
     where auth_user_id = auth.uid()
       and active = true
       and (role in ('HR_MANAGER', 'HR_OFFICER') or is_gm = true)
  );
$$;

create or replace function public.is_hr_manager_or_gm()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles
     where auth_user_id = auth.uid()
       and active = true
       and (role = 'HR_MANAGER' or is_gm = true)
  );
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

  -- Allow seeing own department colleagues, own supervisor, direct reports, and top-of-chain approvers (HR Manager / GM)
  if v_target.dept = v_me.dept then return true; end if;
  if v_target.id = v_me.supervisor_id then return true; end if;
  if v_target.supervisor_id = v_me.id then return true; end if;
  if v_target.role = 'HR_MANAGER' or v_target.is_gm then return true; end if;

  return false;
end;
$$;

create or replace function public.can_manage_target(p_target_id bigint)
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

  if v_me.role = 'MANAGER' and not v_me.is_gm and v_target.dept = v_me.dept then return true; end if;
  if v_me.role = 'SUPERVISOR' and v_target.supervisor_id = v_me.id then return true; end if;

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
  -- Department colleagues can see Approved calendar availability in their own department
  if p_status = 'Approved' and v_target.dept = v_me.dept then return true; end if;

  return false;
end;
$$;

-- Anonymous login lookup: maps active JB registration number to Supabase Auth email
create or replace function public.resolve_login_email(p_reg_number text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text;
  v_email text;
begin
  v_clean := upper(regexp_replace(trim(coalesce(p_reg_number, '')), '\s+', '', 'g'));
  if v_clean !~ '^JB[0-9]{2,6}$' then
    return null;
  end if;

  select auth_email
    into v_email
    from public.profiles
   where upper(reg_number) = v_clean
     and active = true
   limit 1;

  return v_email;
end;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- ============================================================
-- 2. Enable Row Level Security & Policies
-- ============================================================

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.leave_types enable row level security;
alter table public.holidays enable row level security;
alter table public.entitlements enable row level security;
alter table public.leaves enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_settings enable row level security;

-- departments
drop policy if exists "departments_select" on public.departments;
create policy "departments_select" on public.departments
  for select to authenticated using (public.current_profile_id() is not null);

-- leave_types
drop policy if exists "leave_types_select" on public.leave_types;
create policy "leave_types_select" on public.leave_types
  for select to authenticated using (public.current_profile_id() is not null);

-- holidays
drop policy if exists "holidays_select" on public.holidays;
create policy "holidays_select" on public.holidays
  for select to authenticated using (public.current_profile_id() is not null);

-- app_settings
drop policy if exists "app_settings_select" on public.app_settings;
create policy "app_settings_select" on public.app_settings
  for select to authenticated using (public.current_profile_id() is not null);

-- profiles (mutations go via RPCs or manage-staff Edge Function)
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (public.can_view_profile(id));

-- entitlements
drop policy if exists "entitlements_select" on public.entitlements;
create policy "entitlements_select" on public.entitlements
  for select to authenticated using (public.can_manage_target(user_id));

-- leaves (mutations go via workflow RPCs)
drop policy if exists "leaves_select" on public.leaves;
create policy "leaves_select" on public.leaves
  for select to authenticated using (public.can_view_leave_row(user_id, status));

-- notifications
drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications
  for select to authenticated using (user_id = public.current_profile_id());

-- audit_log (append-only; HR/GM see all, supervisors/managers see own dept or own actions)
drop policy if exists "audit_log_select" on public.audit_log;
create policy "audit_log_select" on public.audit_log
  for select to authenticated using (
    public.is_org_admin()
    or exists (
      select 1
        from public.profiles me
       where me.id = public.current_profile_id()
         and me.role in ('SUPERVISOR', 'MANAGER')
         and (audit_log.dept = me.dept or audit_log.actor_id = me.id)
    )
  );

-- push_subscriptions
drop policy if exists "push_subs_select" on public.push_subscriptions;
create policy "push_subs_select" on public.push_subscriptions
  for select to authenticated using (user_id = public.current_profile_id());

drop policy if exists "push_subs_insert" on public.push_subscriptions;
create policy "push_subs_insert" on public.push_subscriptions
  for insert to authenticated with check (user_id = public.current_profile_id());

drop policy if exists "push_subs_update" on public.push_subscriptions;
create policy "push_subs_update" on public.push_subscriptions
  for update to authenticated using (user_id = public.current_profile_id())
  with check (user_id = public.current_profile_id());

drop policy if exists "push_subs_delete" on public.push_subscriptions;
create policy "push_subs_delete" on public.push_subscriptions
  for delete to authenticated using (user_id = public.current_profile_id());

-- ============================================================
-- 3. Domain Calculations (Workdays, Chains, Balances)
-- ============================================================

create or replace function public.working_days_between(p_start date, p_end date, p_dept text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from generate_series(p_start, p_end, interval '1 day') as gs(d)
   where extract(dow from gs.d) <> 0
     and (coalesce(p_dept, '') = 'Security' or extract(dow from gs.d) <> 6)
     and not exists (
       select 1 from public.holidays h where h.date = gs.d::date
     );
$$;

create or replace function public.chain_for_role(p_role text)
returns text[]
language sql
immutable
as $$
  select case p_role
    when 'EMPLOYEE' then array['SUPERVISOR', 'MANAGER', 'HR_MANAGER']::text[]
    when 'SUPERVISOR' then array['MANAGER', 'HR_MANAGER']::text[]
    when 'MANAGER' then array['HR_MANAGER']::text[]
    when 'HR_OFFICER' then array['HR_MANAGER']::text[]
    when 'HR_MANAGER' then array['GM']::text[]
    else array['SUPERVISOR', 'MANAGER', 'HR_MANAGER']::text[]
  end;
$$;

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
begin
  select * into v_app from public.profiles where id = p_applicant_id;
  if v_app.id is null or coalesce(p_step, '') = '' then
    return null;
  end if;

  if p_step = 'SUPERVISOR' then
    if v_app.supervisor_id is null or v_app.supervisor_id = v_app.id then
      return null;
    end if;
    select id into v_res
      from public.profiles
     where id = v_app.supervisor_id
       and active = true
     limit 1;
    return v_res;
  elsif p_step = 'MANAGER' then
    select id into v_res
      from public.profiles
     where active = true
       and role = 'MANAGER'
       and is_gm = false
       and dept = v_app.dept
       and id <> v_app.id
     order by id asc
     limit 1;
    return v_res;
  elsif p_step = 'HR_MANAGER' then
    select id into v_res
      from public.profiles
     where active = true
       and role = 'HR_MANAGER'
       and id <> v_app.id
     order by id asc
     limit 1;
    return v_res;
  elsif p_step = 'GM' then
    select id into v_res
      from public.profiles
     where active = true
       and is_gm = true
       and id <> v_app.id
     order by id asc
     limit 1;
    return v_res;
  end if;

  return null;
end;
$$;

create or replace function public.entitlement_for_year(p_user_id bigint, p_type_name text, p_year int)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days int;
  v_lt public.leave_types;
  v_tier int;
begin
  select days into v_days
    from public.entitlements
   where user_id = p_user_id
     and leave_type_name = p_type_name
     and year = p_year;
  if v_days is not null then
    return v_days;
  end if;

  select * into v_lt from public.leave_types where name = p_type_name limit 1;
  if v_lt.key = 'annual' or p_type_name = 'Annual Leave' then
    select annual_tier into v_tier from public.profiles where id = p_user_id;
    return coalesce(v_tier, 10);
  end if;

  return coalesce(v_lt.entitlement, 0);
end;
$$;

create or replace function public.used_days_for_year(
  p_user_id bigint,
  p_type_name text,
  p_status text,
  p_year int,
  p_exclude_leave_id bigint default null
)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dept text;
  v_total int;
begin
  select dept into v_dept from public.profiles where id = p_user_id;
  select coalesce(sum(public.working_days_between(l.start_date, l.end_date, v_dept)), 0)::int
    into v_total
    from public.leaves l
   where l.user_id = p_user_id
     and l.type = p_type_name
     and l.status = p_status
     and extract(year from l.start_date)::int = p_year
     and (p_exclude_leave_id is null or l.id <> p_exclude_leave_id);
  return coalesce(v_total, 0);
end;
$$;

create or replace function public.format_period(p_start date, p_end date)
returns text
language sql
immutable
as $$
  select case
    when p_start = p_end then to_char(p_start, 'DD Mon YYYY')
    when date_trunc('month', p_start) = date_trunc('month', p_end) then
      to_char(p_start, 'DD') || '–' || to_char(p_end, 'DD Mon YYYY')
    when extract(year from p_start) = extract(year from p_end) then
      to_char(p_start, 'DD Mon') || ' – ' || to_char(p_end, 'DD Mon YYYY')
    else
      to_char(p_start, 'DD Mon YYYY') || ' – ' || to_char(p_end, 'DD Mon YYYY')
  end;
$$;

create or replace function public.step_label(p_step text)
returns text
language sql
immutable
as $$
  select case p_step
    when 'SUPERVISOR' then 'Supervisor'
    when 'MANAGER' then 'Manager'
    when 'HR_MANAGER' then 'HR Manager'
    when 'GM' then 'General Manager'
    else coalesce(p_step, '')
  end;
$$;

-- ============================================================
-- 4. Transactional Leave Workflow RPCs
-- ============================================================

create or replace function public.submit_leave_rpc(
  p_user_id bigint,
  p_type text,
  p_start date,
  p_end date,
  p_reason text,
  p_doc_name text default '',
  p_doc_path text default ''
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

  if p_end < p_start then
    return jsonb_build_object('ok', false, 'message', 'End date must be on or after start date.');
  end if;

  select * into v_lt from public.leave_types where name = p_type and active = true;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Selected leave type is not active.');
  end if;

  if not (v_emp.gender = any(v_lt.eligible_genders)) then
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

  if v_lt.key = 'casual' and v_emp.employment_status in ('Confirmed', 'Permanent') then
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

  -- Build approval chain and advance past vacant roles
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
    doc_name, doc_path, chain, stage, trail
  ) values (
    v_emp.id, v_lt.name, p_start, p_end, coalesce(nullif(trim(p_reason), ''), '—'),
    current_date, 'Pending',
    coalesce(trim(p_doc_name), ''), coalesce(trim(p_doc_path), ''),
    v_chain, v_stage, v_trail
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
  p_doc_path text default null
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
  select * into v_lt from public.leave_types where name = p_type and active = true;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Selected leave type is not active.');
  end if;

  if not (v_emp.gender = any(v_lt.eligible_genders)) then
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

  if v_lt.key = 'casual' and v_emp.employment_status in ('Confirmed', 'Permanent') then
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
         doc_path = coalesce(trim(v_doc_path), '')
   where id = v_leave.id;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Edited leave #' || v_leave.id, 'leave:' || v_leave.id, v_emp.dept);

  return jsonb_build_object('ok', true, 'message', 'Request updated.');
end;
$$;

create or replace function public.decide_leave_rpc(
  p_leave_id bigint,
  p_action text,
  p_comment text,
  p_override boolean default false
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
  v_step text;
  v_step_name text;
  v_current_approver bigint;
  v_next_approver_id bigint;
  v_next_approver public.profiles;
  v_stage int;
  v_trail jsonb;
  v_period text;
  v_approved_names text;
  v_officer record;
begin
  select * into v_actor from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_actor.id is null then
    return jsonb_build_object('ok', false, 'message', 'Authentication required.');
  end if;

  if p_action not in ('Approved', 'Rejected') then
    return jsonb_build_object('ok', false, 'message', 'Invalid decision action.');
  end if;

  if p_action = 'Rejected' and coalesce(trim(p_comment), '') = '' then
    return jsonb_build_object('ok', false, 'message', 'A comment is required to reject.');
  end if;

  select * into v_leave from public.leaves where id = p_leave_id for update;
  if v_leave.id is null then
    return jsonb_build_object('ok', false, 'message', 'Request not found.');
  end if;

  if v_leave.status <> 'Pending' then
    return jsonb_build_object('ok', false, 'message', 'This request is no longer pending.');
  end if;

  if v_leave.user_id = v_actor.id then
    return jsonb_build_object('ok', false, 'message', 'You cannot decide your own leave.');
  end if;

  if v_actor.role = 'HR_OFFICER' then
    return jsonb_build_object('ok', false, 'message', 'HR Officers record approved leave and cannot decide requests.');
  end if;

  select * into v_emp from public.profiles where id = v_leave.user_id;
  if v_emp.id is null then
    return jsonb_build_object('ok', false, 'message', 'Employee not found.');
  end if;

  v_stage := v_leave.stage;
  v_trail := coalesce(v_leave.trail, '[]'::jsonb);

  -- Find the real current stage approver (skipping any newly vacated steps)
  while v_stage < coalesce(array_length(v_leave.chain, 1), 0) loop
    v_current_approver := public.resolve_step_approver(v_emp.id, v_leave.chain[v_stage + 1]);
    exit when v_current_approver is not null and v_current_approver <> v_emp.id;
    v_trail := v_trail || jsonb_build_array(jsonb_build_object(
      'step', v_leave.chain[v_stage + 1],
      'userId', null,
      'name', '(vacant)',
      'title', '',
      'action', 'Skipped',
      'at', current_date::text,
      'comment', 'No valid approver; skipped'
    ));
    v_stage := v_stage + 1;
  end loop;

  -- Enforce strict stage ownership unless HR Manager / GM explicitly invokes override
  if p_override then
    if not (v_actor.role = 'HR_MANAGER' or v_actor.is_gm) then
      return jsonb_build_object('ok', false, 'message', 'Only HR Manager or General Manager can override approvals.');
    end if;
  else
    if v_current_approver is null or v_current_approver <> v_actor.id then
      return jsonb_build_object('ok', false, 'message', 'This request is not awaiting your stage right now.');
    end if;
  end if;

  v_step := v_leave.chain[least(v_stage + 1, coalesce(array_length(v_leave.chain, 1), 1))];
  v_step_name := public.step_label(v_step);
  v_period := public.format_period(v_leave.start_date, v_leave.end_date);

  v_trail := v_trail || jsonb_build_array(jsonb_build_object(
    'step', v_step,
    'userId', v_actor.id,
    'name', v_actor.name,
    'title', v_actor.title,
    'action', p_action,
    'at', current_date::text,
    'comment', coalesce(p_comment, '')
  ));

  -- Rejection
  if p_action = 'Rejected' then
    update public.leaves
       set status = 'Rejected',
           comment = coalesce(p_comment, ''),
           decided_by = v_actor.id,
           decided_at = current_date,
           stage = v_stage,
           trail = v_trail
     where id = v_leave.id;

    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_emp.id,
      'Rejected by ' || v_actor.name || ' (' || v_actor.title || ')',
      v_leave.type || ' ' || v_period || ' was rejected.' || case when coalesce(trim(p_comment), '') <> '' then ' Comment: ' || trim(p_comment) else '' end,
      current_date,
      false,
      jsonb_build_object('view', 'myapps', 'leaveId', v_leave.id),
      jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
    );

    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (
      v_actor.id,
      v_actor.name,
      case when p_override then 'HR override: ' else '' end || 'Rejected leave #' || v_leave.id || ' for ' || v_emp.name || ' (' || v_leave.type || ' ' || v_period || ')',
      'leave:' || v_leave.id,
      v_emp.dept
    );

    return jsonb_build_object('ok', true, 'message', 'Request rejected for ' || v_emp.name || '.');
  end if;

  -- Override approval (skips remaining chain, gives final approval, notifies HR Officers)
  if p_override then
    update public.leaves
       set status = 'Approved',
           stage = coalesce(array_length(v_leave.chain, 1), 1),
           comment = coalesce(p_comment, ''),
           decided_by = v_actor.id,
           decided_at = current_date,
           trail = v_trail
     where id = v_leave.id;

    select string_agg((elem->>'name') || ' (' || public.step_label(elem->>'step') || ')', ', ')
      into v_approved_names
      from jsonb_array_elements(v_trail) elem
     where elem->>'action' = 'Approved';

    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_emp.id,
      'Fully approved',
      v_actor.name || ' (' || v_actor.title || ') gave final approval. Approved by: ' || coalesce(v_approved_names, v_actor.name) || '.',
      current_date,
      false,
      jsonb_build_object('view', 'myapps', 'leaveId', v_leave.id),
      jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
    );

    for v_officer in select id from public.profiles where active = true and role = 'HR_OFFICER' loop
      insert into public.notifications (user_id, title, body, at, read, link, actor)
      values (
        v_officer.id,
        'Ready to record/file',
        v_emp.name || ' ' || v_leave.type || ' fully approved. Ready to record and file.',
        current_date,
        false,
        jsonb_build_object('view', 'allapps', 'leaveId', v_leave.id),
        jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
      );
    end loop;

    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (
      v_actor.id,
      v_actor.name,
      'HR override: Approved leave #' || v_leave.id || ' for ' || v_emp.name || ' (' || v_leave.type || ' ' || v_period || ')',
      'leave:' || v_leave.id,
      v_emp.dept
    );

    return jsonb_build_object('ok', true, 'message', 'Request approved for ' || v_emp.name || '.');
  end if;

  -- Normal stage approval: advance stage and skip any vacant subsequent roles
  v_stage := v_stage + 1;
  while v_stage < coalesce(array_length(v_leave.chain, 1), 0) loop
    v_next_approver_id := public.resolve_step_approver(v_emp.id, v_leave.chain[v_stage + 1]);
    exit when v_next_approver_id is not null and v_next_approver_id <> v_emp.id;
    v_trail := v_trail || jsonb_build_array(jsonb_build_object(
      'step', v_leave.chain[v_stage + 1],
      'userId', null,
      'name', '(vacant)',
      'title', '',
      'action', 'Skipped',
      'at', current_date::text,
      'comment', 'No valid approver; skipped'
    ));
    v_stage := v_stage + 1;
  end loop;

  if v_stage >= coalesce(array_length(v_leave.chain, 1), 0) then
    update public.leaves
       set status = 'Approved',
           stage = coalesce(array_length(v_leave.chain, 1), 1),
           comment = coalesce(p_comment, ''),
           decided_by = v_actor.id,
           decided_at = current_date,
           trail = v_trail
     where id = v_leave.id;

    select string_agg((elem->>'name') || ' (' || public.step_label(elem->>'step') || ')', ', ')
      into v_approved_names
      from jsonb_array_elements(v_trail) elem
     where elem->>'action' = 'Approved';

    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_emp.id,
      'Fully approved',
      v_actor.name || ' (' || v_actor.title || ') gave final approval. Approved by: ' || coalesce(v_approved_names, v_actor.name) || '.',
      current_date,
      false,
      jsonb_build_object('view', 'myapps', 'leaveId', v_leave.id),
      jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
    );

    for v_officer in select id from public.profiles where active = true and role = 'HR_OFFICER' loop
      insert into public.notifications (user_id, title, body, at, read, link, actor)
      values (
        v_officer.id,
        'Ready to record/file',
        v_emp.name || ' ' || v_leave.type || ' fully approved. Ready to record and file.',
        current_date,
        false,
        jsonb_build_object('view', 'allapps', 'leaveId', v_leave.id),
        jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
      );
    end loop;

    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (
      v_actor.id,
      v_actor.name,
      'Approved leave #' || v_leave.id || ' for ' || v_emp.name || ' (' || v_leave.type || ' ' || v_period || '), final',
      'leave:' || v_leave.id,
      v_emp.dept
    );
  else
    update public.leaves
       set stage = v_stage,
           comment = coalesce(p_comment, ''),
           decided_by = v_actor.id,
           decided_at = current_date,
           trail = v_trail
     where id = v_leave.id;

    select * into v_next_approver from public.profiles where id = v_next_approver_id;

    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_emp.id,
      v_step_name || ' approved your leave',
      v_actor.name || ' (' || v_actor.title || ') approved your ' || v_leave.type || ' ' || v_period || '. Next: ' || coalesce(v_next_approver.name || ' (' || v_next_approver.title || ')', 'HR') || '.',
      current_date,
      false,
      jsonb_build_object('view', 'myapps', 'leaveId', v_leave.id),
      jsonb_build_object('id', v_actor.id, 'name', v_actor.name, 'title', v_actor.title)
    );

    if v_next_approver.id is not null then
      insert into public.notifications (user_id, title, body, at, read, link, actor)
      values (
        v_next_approver.id,
        'Approval needed',
        v_emp.name || ' applied for ' || v_leave.type || ' ' || v_period || '. ' || v_actor.name || ' (' || v_actor.title || ') approved. Awaiting your approval.',
        current_date,
        false,
        jsonb_build_object('view', 'approvals', 'leaveId', v_leave.id),
        jsonb_build_object('id', v_emp.id, 'name', v_emp.name, 'title', v_emp.title)
      );
    end if;

    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (
      v_actor.id,
      v_actor.name,
      'Approved leave #' || v_leave.id || ' for ' || v_emp.name || ' at ' || v_step_name || ' stage (' || v_leave.type || ' ' || v_period || ')',
      'leave:' || v_leave.id,
      v_emp.dept
    );
  end if;

  return jsonb_build_object('ok', true, 'message', 'Request approved for ' || v_emp.name || '.');
end;
$$;

create or replace function public.cancel_leave_rpc(p_leave_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_leave public.leaves;
  v_emp public.profiles;
  v_was text;
  v_period text;
  v_notify_id bigint;
  v_hr_id bigint;
  v_mgr_id bigint;
begin
  select * into v_actor from public.profiles where auth_user_id = auth.uid() and active = true limit 1;
  if v_actor.id is null then
    return jsonb_build_object('ok', false, 'message', 'Authentication required.');
  end if;

  select * into v_leave from public.leaves where id = p_leave_id for update;
  if v_leave.id is null then
    return jsonb_build_object('ok', false, 'message', 'Request not found.');
  end if;

  if v_leave.user_id <> v_actor.id and not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'You cannot cancel this request.');
  end if;

  if v_leave.status not in ('Pending', 'Approved') then
    return jsonb_build_object('ok', false, 'message', 'Only pending or approved requests can be cancelled.');
  end if;

  if v_leave.status = 'Approved' and v_leave.start_date <= current_date and not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'Approved leave that has already started can only be cancelled by HR.');
  end if;

  select * into v_emp from public.profiles where id = v_leave.user_id;
  v_was := v_leave.status;
  v_period := public.format_period(v_leave.start_date, v_leave.end_date);

  if v_was = 'Pending' and v_leave.stage < coalesce(array_length(v_leave.chain, 1), 0) then
    v_notify_id := public.resolve_step_approver(v_emp.id, v_leave.chain[v_leave.stage + 1]);
  end if;

  update public.leaves
     set status = 'Cancelled',
         trail = coalesce(trail, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'step', 'CANCELLED',
           'userId', v_actor.id,
           'name', v_actor.name,
           'title', v_actor.title,
           'action', 'Cancelled',
           'at', current_date::text,
           'comment', 'Cancelled from ' || v_was
         ))
   where id = v_leave.id;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (
    v_actor.id,
    v_actor.name,
    'Cancelled leave #' || v_leave.id || ' (' || v_was || ' -> Cancelled)',
    'leave:' || v_leave.id,
    coalesce(v_emp.dept, '')
  );

  if v_was = 'Pending' and v_notify_id is not null and v_notify_id <> v_actor.id then
    insert into public.notifications (user_id, title, body, at, read, link, actor)
    values (
      v_notify_id,
      'Leave cancelled',
      v_emp.name || ' cancelled ' || v_leave.type || ' ' || v_period || '.',
      current_date,
      false,
      jsonb_build_object('view', 'approvals', 'leaveId', v_leave.id),
      jsonb_build_object('id', v_emp.id, 'name', v_emp.name, 'title', v_emp.title)
    );
  elsif v_was = 'Approved' then
    -- Notify department manager and HR manager when an approved leave is cancelled
    v_mgr_id := public.resolve_step_approver(v_emp.id, 'MANAGER');
    v_hr_id := public.resolve_step_approver(v_emp.id, 'HR_MANAGER');
    if v_mgr_id is not null and v_mgr_id <> v_actor.id then
      insert into public.notifications (user_id, title, body, at, read, link, actor)
      values (
        v_mgr_id,
        'Approved leave cancelled',
        v_emp.name || ' cancelled previously approved ' || v_leave.type || ' (' || v_period || ').',
        current_date,
        false,
        jsonb_build_object('view', 'team', 'leaveId', v_leave.id),
        jsonb_build_object('id', v_emp.id, 'name', v_emp.name, 'title', v_emp.title)
      );
    end if;
    if v_hr_id is not null and v_hr_id <> v_actor.id and v_hr_id is distinct from v_mgr_id then
      insert into public.notifications (user_id, title, body, at, read, link, actor)
      values (
        v_hr_id,
        'Approved leave cancelled',
        v_emp.name || ' cancelled previously approved ' || v_leave.type || ' (' || v_period || ').',
        current_date,
        false,
        jsonb_build_object('view', 'allapps', 'leaveId', v_leave.id),
        jsonb_build_object('id', v_emp.id, 'name', v_emp.name, 'title', v_emp.title)
      );
    end if;
  end if;

  return jsonb_build_object('ok', true, 'message', 'Leave cancelled. Balance has been restored.');
end;
$$;

-- ============================================================
-- 5. Profile, Notification, Audit, and HR Admin RPCs
-- ============================================================

create or replace function public.mark_notification_read_rpc(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notifications
     set read = true
   where id = p_id
     and user_id = public.current_profile_id();
end;
$$;

create or replace function public.mark_all_notifications_read_rpc()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notifications
     set read = true
   where user_id = public.current_profile_id()
     and read = false;
end;
$$;

create or replace function public.update_my_prefs_rpc(p_sound boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set prefs = coalesce(prefs, '{}'::jsonb) || jsonb_build_object('sound', p_sound)
   where id = public.current_profile_id();
end;
$$;

create or replace function public.update_my_photo_rpc(p_photo_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set photo_path = nullif(trim(coalesce(p_photo_path, '')), '')
   where id = public.current_profile_id();
end;
$$;

create or replace function public.complete_password_change_rpc()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me public.profiles;
begin
  select * into v_me from public.profiles where id = public.current_profile_id();
  if v_me.id is null then return; end if;

  update public.profiles
     set must_change_password = false
   where id = v_me.id;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_me.id, v_me.name, 'Updated account password', 'profile:' || v_me.id, v_me.dept);
end;
$$;

create or replace function public.verify_audit_ledger_rpc()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row record;
  v_prev text := 'GENESIS';
  v_expected text;
  v_count int := 0;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'Restricted to HR Manager and General Manager.');
  end if;

  for v_row in select * from public.audit_log order by id asc loop
    v_count := v_count + 1;
    if coalesce(v_row.prev_hash, 'GENESIS') <> v_prev then
      return jsonb_build_object('ok', false, 'at', v_row.id, 'count', v_count);
    end if;
    v_expected := encode(
      extensions.digest(v_prev || '|' || v_row.at::text || '|' || v_row.actor || '|' || v_row.action || '|' || coalesce(v_row.ref, ''), 'sha256'),
      'hex'
    );
    if v_row.entry_hash <> v_expected then
      return jsonb_build_object('ok', false, 'at', v_row.id, 'count', v_count);
    end if;
    v_prev := v_row.entry_hash;
  end loop;

  return jsonb_build_object('ok', true, 'count', v_count);
end;
$$;

create or replace function public.hr_set_annual_tier_rpc(p_user_id bigint, p_days smallint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_target public.profiles;
  v_year int := extract(year from current_date)::int;
begin
  if not public.is_org_admin() then
    return jsonb_build_object('ok', false, 'message', 'HR permission required.');
  end if;
  if p_days not in (10, 15, 20) then
    return jsonb_build_object('ok', false, 'message', 'Annual tier must be 10, 15, or 20 days.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();
  select * into v_target from public.profiles where id = p_user_id;
  if v_target.id is null then
    return jsonb_build_object('ok', false, 'message', 'Employee not found.');
  end if;

  update public.profiles set annual_tier = p_days where id = p_user_id;

  insert into public.entitlements (user_id, leave_type_name, year, days)
  values (p_user_id, 'Annual Leave', v_year, p_days)
  on conflict (user_id, leave_type_name, year) do update set days = excluded.days;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Set annual tier for ' || v_target.name || ' to ' || p_days || ' days', 'profile:' || p_user_id, v_target.dept);

  return jsonb_build_object('ok', true, 'message', 'Annual tier set to ' || p_days || ' days for ' || v_target.name || '.');
end;
$$;

create or replace function public.hr_add_department_rpc(p_name text, p_cc_title text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_clean text := trim(coalesce(p_name, ''));
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;
  if v_clean = '' then
    return jsonb_build_object('ok', false, 'message', 'Department name is required.');
  end if;
  if exists (select 1 from public.departments where lower(name) = lower(v_clean)) then
    return jsonb_build_object('ok', false, 'message', 'That department already exists.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();
  insert into public.departments (name, cc_title) values (v_clean, coalesce(nullif(trim(p_cc_title), ''), v_clean || ' Manager'));
  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Added department ' || v_clean, 'dept:' || v_clean, v_clean);

  return jsonb_build_object('ok', true, 'message', 'Department added.');
end;
$$;

create or replace function public.hr_remove_department_rpc(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;
  if exists (select 1 from public.profiles where dept = p_name) then
    return jsonb_build_object('ok', false, 'message', 'Department has staff. Reassign them first.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();
  delete from public.departments where name = p_name;
  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Removed department ' || p_name, 'dept:' || p_name, p_name);

  return jsonb_build_object('ok', true, 'message', 'Removed department ' || p_name || '.');
end;
$$;

create or replace function public.hr_upsert_leave_type_rpc(
  p_id bigint,
  p_name text,
  p_color text,
  p_entitlement smallint,
  p_doc_required boolean,
  p_eligible_genders text[] default array['Female', 'Male', '']::text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_clean text := trim(coalesce(p_name, ''));
  v_days smallint := greatest(1, least(180, coalesce(p_entitlement, 10)));
  v_year int := extract(year from current_date)::int;
  v_genders text[] := coalesce(p_eligible_genders, array['Female', 'Male', '']::text[]);
  v_new_id bigint;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;
  if v_clean = '' then
    return jsonb_build_object('ok', false, 'message', 'Leave type name is required.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();

  if p_id is not null then
    update public.leave_types
       set name = v_clean,
           color = coalesce(nullif(trim(p_color), ''), '#0b4d36'),
           entitlement = v_days,
           doc_required = coalesce(p_doc_required, false),
           eligible_genders = v_genders
     where id = p_id;
    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (v_actor.id, v_actor.name, 'Updated leave type ' || v_clean, 'leave_type:' || p_id, v_actor.dept);
    return jsonb_build_object('ok', true, 'message', 'Leave type updated.');
  else
    insert into public.leave_types (name, color, entitlement, doc_required, eligible_genders, active)
    values (v_clean, coalesce(nullif(trim(p_color), ''), '#0b4d36'), v_days, coalesce(p_doc_required, false), v_genders, true)
    returning id into v_new_id;

    insert into public.entitlements (user_id, leave_type_name, year, days)
    select u.id, v_clean, v_year, v_days
      from public.profiles u
    on conflict (user_id, leave_type_name, year) do nothing;

    insert into public.audit_log (actor_id, actor, action, ref, dept)
    values (v_actor.id, v_actor.name, 'Added leave type ' || v_clean, 'leave_type:' || v_new_id, v_actor.dept);
    return jsonb_build_object('ok', true, 'message', 'Leave type added.');
  end if;
exception when unique_violation then
  return jsonb_build_object('ok', false, 'message', 'A leave type with that name already exists.');
end;
$$;

create or replace function public.hr_toggle_leave_type_rpc(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_lt public.leave_types;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;
  select * into v_actor from public.profiles where id = public.current_profile_id();
  update public.leave_types set active = not active where id = p_id returning * into v_lt;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Leave type not found.');
  end if;
  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, case when v_lt.active then 'Enabled' else 'Disabled' end || ' leave type ' || v_lt.name, 'leave_type:' || p_id, v_actor.dept);
  return jsonb_build_object('ok', true, 'message', (case when v_lt.active then 'Enabled ' else 'Disabled ' end) || v_lt.name || '.');
end;
$$;

create or replace function public.hr_sync_leave_type_entitlements_rpc(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_lt public.leave_types;
  v_year int := extract(year from current_date)::int;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;
  select * into v_lt from public.leave_types where name = p_name;
  if v_lt.id is null then
    return jsonb_build_object('ok', false, 'message', 'Select or save a leave type first.');
  end if;
  select * into v_actor from public.profiles where id = public.current_profile_id();

  insert into public.entitlements (user_id, leave_type_name, year, days)
  select u.id, v_lt.name, v_year,
         case when v_lt.key = 'annual' or v_lt.name = 'Annual Leave' then u.annual_tier else v_lt.entitlement end
    from public.profiles u
   where u.active = true
  on conflict (user_id, leave_type_name, year) do update set days = excluded.days;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Applied default entitlement for ' || v_lt.name, 'leave_type:' || v_lt.id, v_actor.dept);

  return jsonb_build_object('ok', true, 'message', 'Entitlement synced for ' || v_lt.name || '.');
end;
$$;

create or replace function public.hr_add_holiday_rpc(p_date date, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_clean text := trim(coalesce(p_name, ''));
begin
  if not public.is_org_admin() then
    return jsonb_build_object('ok', false, 'message', 'HR permission required.');
  end if;
  if v_clean = '' then
    return jsonb_build_object('ok', false, 'message', 'Holiday name is required.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();
  insert into public.holidays (date, name)
  values (p_date, v_clean)
  on conflict (date) do update set name = excluded.name;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Added holiday ' || v_clean || ' (' || p_date::text || ')', 'holiday:' || p_date::text, v_actor.dept);

  return jsonb_build_object('ok', true, 'message', 'Holiday added.');
end;
$$;

create or replace function public.hr_remove_holiday_rpc(p_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_old text;
begin
  if not public.is_org_admin() then
    return jsonb_build_object('ok', false, 'message', 'HR permission required.');
  end if;
  select name into v_old from public.holidays where date = p_date;
  if v_old is null then
    return jsonb_build_object('ok', false, 'message', 'Holiday not found.');
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();
  delete from public.holidays where date = p_date;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (v_actor.id, v_actor.name, 'Removed holiday ' || v_old || ' (' || p_date::text || ')', 'holiday:' || p_date::text, v_actor.dept);

  return jsonb_build_object('ok', true, 'message', 'Removed ' || v_old || '.');
end;
$$;

grant execute on function public.submit_leave_rpc(bigint, text, date, date, text, text, text) to authenticated;
grant execute on function public.edit_leave_rpc(bigint, text, date, date, text, text, text) to authenticated;
grant execute on function public.decide_leave_rpc(bigint, text, text, boolean) to authenticated;
grant execute on function public.cancel_leave_rpc(bigint) to authenticated;
grant execute on function public.mark_notification_read_rpc(bigint) to authenticated;
grant execute on function public.mark_all_notifications_read_rpc() to authenticated;
grant execute on function public.update_my_prefs_rpc(boolean) to authenticated;
grant execute on function public.update_my_photo_rpc(text) to authenticated;
grant execute on function public.complete_password_change_rpc() to authenticated;
grant execute on function public.verify_audit_ledger_rpc() to authenticated;
grant execute on function public.hr_set_annual_tier_rpc(bigint, smallint) to authenticated;
grant execute on function public.hr_add_department_rpc(text, text) to authenticated;
grant execute on function public.hr_remove_department_rpc(text) to authenticated;
grant execute on function public.hr_upsert_leave_type_rpc(bigint, text, text, smallint, boolean, text[]) to authenticated;
grant execute on function public.hr_toggle_leave_type_rpc(bigint) to authenticated;
grant execute on function public.hr_sync_leave_type_entitlements_rpc(text) to authenticated;
grant execute on function public.hr_add_holiday_rpc(date, text) to authenticated;
grant execute on function public.hr_remove_holiday_rpc(date) to authenticated;

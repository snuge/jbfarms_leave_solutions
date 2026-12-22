-- JB Farms Leave Management — Department Work Schedules & Update RPC
-- Supports configurable Mon-Fri / Mon-Sat department schedules and department editing.

alter table public.departments
  add column if not exists schedule text not null default 'mon-fri'
  check (schedule in ('mon-fri', 'mon-sat'));

update public.departments
   set schedule = 'mon-sat'
 where name = 'Security';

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
     and (
       coalesce(
         (select dep.schedule from public.departments dep where dep.name = p_dept limit 1),
         case when coalesce(p_dept, '') = 'Security' then 'mon-sat' else 'mon-fri' end
       ) = 'mon-sat'
       or extract(dow from gs.d) <> 6
     )
     and not exists (
       select 1 from public.holidays h where h.date = gs.d::date
     );
$$;

create or replace function public.hr_update_department_rpc(
  p_old_name text,
  p_new_name text,
  p_schedule text default 'mon-fri',
  p_update_lead boolean default false,
  p_lead_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_old text := trim(coalesce(p_old_name, ''));
  v_new text := trim(coalesce(p_new_name, ''));
  v_sched text := coalesce(nullif(trim(p_schedule), ''), 'mon-fri');
  v_lead public.profiles;
begin
  if not public.is_hr_manager_or_gm() then
    return jsonb_build_object('ok', false, 'message', 'HR Manager or GM permission required.');
  end if;

  if v_old = '' or not exists (select 1 from public.departments where name = v_old) then
    return jsonb_build_object('ok', false, 'message', 'Department not found.');
  end if;

  if v_new = '' then
    return jsonb_build_object('ok', false, 'message', 'Department name cannot be empty.');
  end if;

  if v_sched not in ('mon-fri', 'mon-sat') then
    return jsonb_build_object('ok', false, 'message', 'Schedule must be mon-fri or mon-sat.');
  end if;

  if lower(v_new) <> lower(v_old) and exists (select 1 from public.departments where lower(name) = lower(v_new)) then
    return jsonb_build_object('ok', false, 'message', 'A department with that name already exists.');
  end if;

  if p_update_lead and p_lead_id is not null then
    select * into v_lead from public.profiles where id = p_lead_id and active = true;
    if v_lead.id is null or v_lead.dept <> v_old then
      return jsonb_build_object('ok', false, 'message', 'Selected department lead must be an active member of this department.');
    end if;
    if v_lead.is_gm or v_lead.role in ('HR_MANAGER', 'HR_OFFICER') then
      return jsonb_build_object('ok', false, 'message', 'Change HR or GM staff roles from Staff Roster instead.');
    end if;
  end if;

  select * into v_actor from public.profiles where id = public.current_profile_id();

  if v_new <> v_old then
    update public.departments
       set name = v_new,
           schedule = v_sched,
           cc_title = case
             when coalesce(cc_title, '') = '' or cc_title = v_old || ' Manager' then v_new || ' Manager'
             else cc_title
           end
     where name = v_old;
  else
    update public.departments
       set schedule = v_sched
     where name = v_old;
  end if;

  if p_update_lead then
    update public.profiles
       set role = 'SUPERVISOR'
     where dept = v_new
       and role = 'MANAGER'
       and is_gm = false
       and (p_lead_id is null or id <> p_lead_id);

    if p_lead_id is not null then
      update public.profiles
         set role = 'MANAGER'
       where id = p_lead_id
         and dept = v_new
         and is_gm = false
         and role not in ('HR_MANAGER', 'HR_OFFICER');
    end if;
  end if;

  insert into public.audit_log (actor_id, actor, action, ref, dept)
  values (
    v_actor.id,
    v_actor.name,
    'Updated department ' || v_old ||
      case when v_new <> v_old then ' -> ' || v_new else '' end ||
      ' (' || case when v_sched = 'mon-sat' then 'Mon-Sat' else 'Mon-Fri' end || ')',
    'dept:' || v_new,
    v_new
  );

  return jsonb_build_object('ok', true, 'message', 'Saved ' || v_new || '.');
end;
$$;

grant execute on function public.hr_update_department_rpc(text, text, text, boolean, bigint) to authenticated;

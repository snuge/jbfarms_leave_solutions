-- Single-round-trip portal bootstrap RPC (SECURITY INVOKER so every RLS policy applies identically).
-- Collapses 11 parallel PostgREST requests on login/hydration into 1 compressed JSONB response.

create or replace function public.get_portal_bootstrap_rpc()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'departments', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.name)
         from (select name, cc_title, schedule from public.departments) t),
      '[]'::jsonb
    ),
    'profiles', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id)
         from public.profiles t),
      '[]'::jsonb
    ),
    'leave_types', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id)
         from public.leave_types t),
      '[]'::jsonb
    ),
    'holidays', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.date)
         from (select date, name from public.holidays) t),
      '[]'::jsonb
    ),
    'entitlements', coalesce(
      (select jsonb_agg(to_jsonb(t))
         from (select user_id, leave_type_name, year, days from public.entitlements) t),
      '[]'::jsonb
    ),
    'leaves', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id desc)
         from public.leaves t),
      '[]'::jsonb
    ),
    'notifications', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id)
         from public.notifications t),
      '[]'::jsonb
    ),
    'audit_log', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id desc)
         from (select * from public.audit_log order by id desc limit 200) t),
      '[]'::jsonb
    ),
    'app_settings', coalesce(
      (select jsonb_agg(to_jsonb(t))
         from (select key, value from public.app_settings) t),
      '[]'::jsonb
    ),
    'approver_delegations', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.start_date)
         from (select * from public.approver_delegations where active = true) t),
      '[]'::jsonb
    ),
    'email_outbox', coalesce(
      (select jsonb_agg(to_jsonb(t) order by t.id desc)
         from (select * from public.email_outbox order by id desc limit 50) t),
      '[]'::jsonb
    )
  );
$$;

grant execute on function public.get_portal_bootstrap_rpc() to authenticated;

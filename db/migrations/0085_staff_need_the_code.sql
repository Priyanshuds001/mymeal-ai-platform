-- Spec 028 AC-ASI-08: a staff session that has not passed the authenticator code, or has gone unused for 12 hours, has no powers in
-- the database. APPLY ONLY AFTER a staff member has set up an authenticator and signed in once.
-- Supabase puts "aal" in every token it issues: aal1 after the email link, aal2 after the code.
create function mymeal.staff_ok() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select not exists (select 1 from mymeal.users where id = auth.uid() and role in ('admin', 'dietitian'))
    or (coalesce(auth.jwt() ->> 'aal', '') <> 'aal1' and not mymeal.staff_session_expired())
$$;
revoke all on function mymeal.staff_ok() from public, anon;
grant execute on function mymeal.staff_ok() to authenticated, service_role;

create or replace function mymeal.is_active() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((select active from mymeal.users where id = auth.uid()), false) and mymeal.staff_ok()
$$;

create or replace function mymeal.my_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select role from mymeal.users where id = auth.uid() and active and mymeal.staff_ok()
$$;

create or replace function mymeal.my_admin_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select admin_role from mymeal.users where id = auth.uid() and active and mymeal.staff_ok()
$$;

create or replace function mymeal.is_admin(roles text[] default null) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.users
    where id = auth.uid() and active and role = 'admin' and (roles is null or admin_role = any (roles))
  ) and mymeal.staff_ok()
$$;

create or replace function mymeal.can(p_action text) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((
    select
      case when u.role = 'dietitian' then 'dietitian' when u.role = 'admin' then u.admin_role end
        = any (
          case p_action
            when 'manage_team' then array['super_admin']
            when 'assign_cooks' then array['super_admin', 'operations']
            when 'manage_cooks' then array['super_admin', 'operations']
            when 'view_customers' then array['super_admin', 'operations', 'support']
            when 'read_health' then array['super_admin', 'ai_quality', 'dietitian']
            when 'whatsapp' then array['super_admin', 'operations', 'support']
            when 'payments' then array['super_admin', 'operations', 'support']
            when 'ai_config' then array['super_admin']
            when 'ai_monitoring' then array['super_admin', 'ai_quality']
            when 'review_cooks' then array['super_admin', 'operations']
            when 'manage_complaints' then array['super_admin', 'operations', 'support']
            when 'view_safety_log' then array['super_admin', 'ai_quality']
            when 'view_audit_log' then array['super_admin']
            when 'reveal_health' then array['super_admin', 'operations']
            else array[]::text[]
          end)
    from mymeal.users u where u.id = auth.uid() and u.active and mymeal.staff_ok()
  ), false)
$$;

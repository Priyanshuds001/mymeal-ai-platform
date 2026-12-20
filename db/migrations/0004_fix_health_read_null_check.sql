-- Spec 002 / 0004: fix found by db/tests/rls.test.sql (AC-RLS-08).
-- In 0002, a cook or customer has admin_role = NULL, so "v_admin in (...)" was NULL and the permission check never raised:
-- any signed-in user could call read_health_profile(). The check now treats NULL as "not allowed".
create or replace function mymeal.read_health_profile(p_profile_id uuid, p_reason text)
returns mymeal.health_profiles
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_role text;
  v_admin text;
  r mymeal.health_profiles;
begin
  select role, admin_role into v_role, v_admin from mymeal.users where id = auth.uid();
  if v_role is distinct from 'dietitian' and coalesce(v_admin, '') not in ('super_admin', 'ai_quality') then
    raise exception 'not allowed to read health profiles' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to read a health profile' using errcode = 'invalid_parameter_value';
  end if;
  select * into r from mymeal.health_profiles where id = p_profile_id;
  if not found then
    raise exception 'profile not found' using errcode = 'no_data_found';
  end if;
  insert into mymeal.audit_log (actor_id, actor_role, subject_profile_id, subject_household_id, action, reason)
  values (auth.uid(), coalesce(v_admin, v_role), r.id, r.household_id, 'read_health_profile', btrim(p_reason));
  return r;
end;
$$;

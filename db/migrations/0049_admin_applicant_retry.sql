-- AC-ADS-09: an applicant stays on the list until their account can sign in with a name and PIN, which needs an address on it,
-- so a half-made account can be finished.
create or replace function mymeal.admin_applicants() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_cooks') then raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('cookId', u.id, 'name', cp.application ->> 'name', 'phone', u.phone)), '[]')
    from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id join auth.users au on au.id = u.id
    where u.role = 'customer' or (u.role = 'cook' and cp.application is not null and au.email is null));
end;
$$;

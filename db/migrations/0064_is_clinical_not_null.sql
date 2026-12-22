-- Security fix. is_clinical() returned NULL, not false, for a customer (no admin role), so `if not mymeal.is_clinical()` did not
-- raise: since migration 0009 a signed-in customer could call admin_map_allergy and confirm a typed allergy.
create or replace function mymeal.is_clinical() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(mymeal.is_active() and (mymeal.my_role() = 'dietitian' or mymeal.my_admin_role() = 'super_admin'), false)
$$;

-- MYAI-009: the apps save answers through save_household_answers, which holds the running week when something gets stricter. A customer's
-- own token may also write the allergies and diet directly, and that held nothing: the cook went on seeing dishes checked against the old
-- answers. These triggers act only on direct writes (inside our own functions current_user is the owner, not authenticated).
create function mymeal.hold_on_direct_health_write() returns trigger
language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
begin
  if tg_table_name = 'allergies' then perform mymeal.flag_eater_plans(new.profile_id);
  else perform mymeal.flag_eater_plans(new.id);
  end if;
  return null;
end;
$$;
revoke all on function mymeal.hold_on_direct_health_write() from public, anon, authenticated;

-- named to run after allergies_touch_profile, so the profile's change time is already new
create trigger allergies_zz_direct_hold after insert or update on mymeal.allergies
  for each row when (current_user = 'authenticated') execute function mymeal.hold_on_direct_health_write();
create trigger health_profiles_zz_direct_hold after update of diet on mymeal.health_profiles
  for each row when (old.diet is distinct from new.diet and current_user = 'authenticated') execute function mymeal.hold_on_direct_health_write();

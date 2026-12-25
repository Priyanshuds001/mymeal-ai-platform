-- MYAI-013: when the only person eating a meal left the home, the meal stayed on the cook's list with nobody to eat it.
create function mymeal.skip_meals_with_nobody() returns trigger
language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
declare n integer;
begin
  update mymeal.meals m set status = 'skipped', skip_reason = 'skipped'
    where m.status = 'scheduled' and m.slot_date >= mymeal.india_today()
      and m.plan_id in (select id from mymeal.meal_plans where household_id = old.household_id and status not in ('rejected', 'completed'))
      and not exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id);
  get diagnostics n = row_count;
  if n > 0 then perform mymeal.notify_cook(old.household_id, n || ' meal(s) are not needed any more: nobody is left to eat them.'); end if;
  return null;
end;
$$;
revoke all on function mymeal.skip_meals_with_nobody() from public, anon, authenticated;
-- runs after the foreign keys have removed the person from their meals
create trigger health_profiles_zz_skip_empty after delete on mymeal.health_profiles
  for each row execute function mymeal.skip_meals_with_nobody();

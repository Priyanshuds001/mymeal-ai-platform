-- The grocery and pantry functions took the confirmed week that starts last, so with next week also confirmed they looked for a list
-- that did not exist: adding from the Pantry failed and Home showed "No list yet". They now take the week the app shows.

-- the week running today, else the one that starts last (as planContextFrom "current" does)
create function mymeal.plan_in_use(p_household uuid) returns uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select id from mymeal.meal_plans
  where household_id = p_household and status in ('confirmed', 'in_progress')
  order by (mymeal.india_today() between start_date and end_date) desc, start_date desc
  limit 1
$$;
revoke all on function mymeal.plan_in_use(uuid) from public, anon, authenticated;

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

select pg_temp.patch(f::regprocedure,
  'select id from mymeal.meal_plans where household_id = p_household and status in (''confirmed'', ''in_progress'') order by start_date desc limit 1',
  'select mymeal.plan_in_use(p_household)')
from unnest(array[
  'mymeal.my_grocery(uuid)', 'mymeal.add_pantry_to_list(uuid)', 'mymeal.add_pantry_item_to_list(uuid, text)'
]) f;
select pg_temp.patch('mymeal.send_list_to_cook(uuid)',
  'select id into v_plan from mymeal.meal_plans where household_id = p_household and status in (''confirmed'', ''in_progress'') order by start_date desc limit 1;',
  'v_plan := mymeal.plan_in_use(p_household);');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);

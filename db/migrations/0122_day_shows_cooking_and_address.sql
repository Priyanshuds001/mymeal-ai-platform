-- MYAI-018: staff could not see that a cook had started. MYAI-019: staff could book a cook for a home with no address and not know.
-- Only whether there is an address is told here, never the address.

CREATE OR REPLACE FUNCTION mymeal.admin_day_dishes(p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to see the day' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(d), '[]') from (
    select p.household_id as "householdId", m.slot as meal, string_agg(distinct r.name, ', ') as dish,
      -- with two dishes and one on hold the cook still comes for the other
      bool_and(mymeal.meal_held_at(m.id, t.due)) as held,
      bool_or(m.status in ('preparing', 'prepared')) as cooking
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id
    join mymeal.recipes r on r.id = m.recipe_id
    cross join lateral (select mymeal.meal_due_at(p.household_id, m.slot_date, m.slot) as due) t
    where m.slot_date = p_date and m.status <> 'skipped' and mymeal.plan_in_use_at(p, t.due)
    group by p.household_id, m.slot) d);
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.admin_homes()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to see homes for assignment' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'code', mymeal.household_code(h.id), 'name', h.name, 'area', h.area,
      'hasAddress', exists (select 1 from mymeal.household_addresses d where d.household_id = h.id and btrim(d.address_line) <> ''),
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', (select coalesce(jsonb_agg(distinct s.slot), '[]') from (
                  select mm.meal_slot as slot from mymeal.member_meals mm
                    join mymeal.health_profiles hp on hp.id = mm.profile_id where hp.household_id = h.id and mm.eats_at_home
                  union
                  select t.slot from mymeal.food_preferences fp
                    join mymeal.health_profiles hp on hp.id = fp.profile_id
                    cross join lateral jsonb_array_elements_text(
                      case when jsonb_typeof(fp.meal_times) = 'array' then fp.meal_times else '[]'::jsonb end) t(slot)
                    where hp.household_id = h.id and hp.is_account_holder) s
                where s.slot in ('breakfast', 'lunch', 'snack', 'dinner')),
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'startDate', coalesce(h.service_from, (select max(p.start_date) from mymeal.meal_plans p where p.household_id = h.id)),
      'endDate', h.service_until,
      'planKind', (select s.plan_kind from mymeal.subscriptions s where s.household_id = h.id order by s.created_at desc limit 1)
    ) order by h.name, h.id), '[]')
    from mymeal.households h
    -- a home whose service has ended and has no live assignment is not waiting for a cook
    where exists (select 1 from mymeal.assignments a where a.household_id = h.id and a.status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused'))
       or (not exists (select 1 from mymeal.subscriptions s where s.household_id = h.id) and not mymeal.home_stays_deleted(h.id))
       or exists (select 1 from mymeal.subscriptions s where s.household_id = h.id and s.status in ('pending_payment', 'active', 'paused')));
end;
$function$;

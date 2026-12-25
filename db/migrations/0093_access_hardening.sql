-- Fixes from the pre-launch database audit of 23 December 2026.

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

-- 1. A cook whose assignment has ended no longer reads that home's grocery items.
select pg_temp.patch('mymeal.cook_ready_items()', 'a.status in (''accepted'', ''active'')',
  'a.status in (''accepted'', ''active'') and a.start_date <= mymeal.india_today() and coalesce(a.end_date, ''infinity'') >= mymeal.india_today()');

-- 2. A finished or paused job keeps its dates and area only: no allergies, diet, dishes or fasting.
create or replace function mymeal.cook_jobs() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'status', a.status, 'code', mymeal.household_code(a.household_id), 'area', h.area,
      'name', case when a.status in ('accepted', 'active') and c.live then h.name end,
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', a.meals, 'start', a.start_date, 'end', a.end_date, 'visitStart', a.visit_start, 'visitEnd', a.visit_end
    ) || case when c.live then jsonb_build_object(
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'dishes', (select coalesce(jsonb_agg(d.name), '[]') from (
          select distinct r.name from mymeal.meal_plans p join mymeal.meals m on m.plan_id = p.id join mymeal.recipes r on r.id = m.recipe_id
          where p.household_id = h.id and p.status in ('confirmed', 'in_progress') order by r.name limit 3) d),
      'fasting', exists (select 1 from mymeal.fasting_days f join mymeal.health_profiles hp on hp.id = f.profile_id where hp.household_id = h.id and f.status = 'active'))
    else jsonb_build_object('diets', '[]'::jsonb, 'avoid', '[]'::jsonb, 'dishes', '[]'::jsonb, 'fasting', false) end
    order by a.start_date, a.id), '[]')
    from mymeal.assignments a join mymeal.households h on h.id = a.household_id
    cross join lateral (select a.status in ('requested', 'accepted', 'active') and coalesce(a.end_date, 'infinity') >= mymeal.india_today() as live) c
    where a.cook_id = auth.uid() and a.status in ('requested', 'accepted', 'active', 'paused', 'completed') and (a.status = 'completed' or coalesce(a.end_date, 'infinity') >= mymeal.india_today()));
end;
$$;

-- 3. The owner of a home may change what it is called and where to reach it, not its service dates, erasure mark or version,
--    and not the staff's planner notes.
revoke update on mymeal.households from authenticated;
grant update (name, flat, area, whatsapp) on mymeal.households to authenticated;
select pg_temp.patch('mymeal.guard_household_preferences()', '  end if;
  return new;',
  '    if (tg_op = ''INSERT'' and new.planner_notes is not null) or (tg_op = ''UPDATE'' and new.planner_notes is distinct from old.planner_notes) then
      raise exception ''only staff can write planner notes'' using errcode = ''insufficient_privilege'';
    end if;
  end if;
  return new;');

-- 4. A cook cannot create their own profile with checks already marked done.
drop policy cook_profiles_insert on mymeal.cook_profiles;

-- 5. Repeated rating comments cannot flood the safety queue: five open ones a day for a home are enough to get a call.
select pg_temp.patch('mymeal.rate_meal(uuid, integer, text, text[], text, integer)', 'if report and not exists (',
  'if report and (select count(*) from mymeal.complaints y where y.household_id = v.household_id and y.type = ''allergy_safety'' and y.status = ''open'' and y.opened_at > now() - interval ''1 day'') < 5 and not exists (');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);

-- AC-ADM-23: the schedule and the day board show what the cook was asked to do at the visit time, not what the week looks like now.
-- A week sent back for review keeps the visits missed before that, and a meal on hold is nobody's missed visit.
-- Tested by db/tests/admin_schedule_truth.test.sql. Never edit this file after it is applied; add a new migration instead.

-- ---------- when a week last stopped and restarted reaching the cook, and when it was last flagged ----------
alter table mymeal.meal_plans
  add column out_of_use_at timestamptz, add column back_in_use_at timestamptz,
  add column flagged_at timestamptz, add column flag_cleared_at timestamptz;

create function mymeal.note_plan_use() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
declare
  v_was boolean := old.status in ('confirmed', 'in_progress');
  v_is boolean := new.status in ('confirmed', 'in_progress');
begin
  if v_was and not v_is then
    new.out_of_use_at := clock_timestamp();
    new.back_in_use_at := null;
  elsif v_is and not v_was and new.out_of_use_at is not null then
    new.back_in_use_at := clock_timestamp();
  end if;
  if old.open_unsafe_flags = 0 and new.open_unsafe_flags > 0 then
    new.flagged_at := clock_timestamp();
    new.flag_cleared_at := null;
  elsif old.open_unsafe_flags > 0 and new.open_unsafe_flags = 0 then
    new.flag_cleared_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function mymeal.note_plan_use() from public, anon, authenticated;

-- weeks already back with the dietitian: their last change is the nearest time there is
update mymeal.meal_plans set out_of_use_at = last_change_at
  where status not in ('confirmed', 'in_progress') and confirmed_at is not null and last_change_at is not null;

create trigger meal_plans_note_use before update of status, open_unsafe_flags on mymeal.meal_plans
  for each row execute function mymeal.note_plan_use();

-- ---------- one meal, as it stood when the cook was due ----------
create function mymeal.meal_due_at(p_household uuid, p_day date, p_slot text) returns timestamptz
language sql stable security definer set search_path = mymeal, pg_temp as $$
  -- the booked visit time, else the usual one (VISIT_WINDOWS in lib/admin/screens/data.ts)
  select (p_day + coalesce(
    (select min(a.visit_start) from mymeal.assignments a where a.household_id = p_household and a.status in ('accepted', 'active', 'completed')
       and p_slot = any (a.meals) and a.start_date <= p_day and coalesce(a.end_date, 'infinity') >= p_day),
    case p_slot when 'breakfast' then time '08:00' when 'lunch' then time '11:00' when 'snack' then time '16:00' else time '18:30' end))
    at time zone 'Asia/Kolkata'
$$;

-- the week was with the cook at that time
create function mymeal.plan_in_use_at(p mymeal.meal_plans, p_at timestamptz) returns boolean
language sql stable set search_path = mymeal, pg_temp as $$
  select case when p.status in ('confirmed', 'in_progress')
    then not coalesce(p.out_of_use_at <= p_at and p_at < p.back_in_use_at, false)
    else p.confirmed_at is not null and coalesce(p_at < p.out_of_use_at, false) end
$$;

-- the hold rule of mymeal.cook_meals (0059) at that time. A hold that began later does not excuse a visit.
create function mymeal.meal_held_at(p_meal uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
    where m.id = p_meal and m.status not in ('served', 'confirmed_eaten', 'partially_eaten', 'unconfirmed')
      and (
        exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id
                and coalesce((select c.action from mymeal.consent_records c where c.profile_id = e.profile_id and c.created_at < p_at
                              order by c.seq desc limit 1), '') <> 'given')
        or (coalesce(p.flagged_at, '-infinity') < p_at
            and case when p.open_unsafe_flags > 0 then true else coalesce(p_at < p.flag_cleared_at, false) end
            and (m.checked_at is null or m.checked_at >= p_at or exists (
                  select 1 from mymeal.meal_eaters e join mymeal.health_profiles h on h.id = e.profile_id
                  where e.meal_id = m.id and h.health_changed_at > m.checked_at and h.health_changed_at < p_at)))))
$$;

revoke all on function mymeal.meal_due_at(uuid, date, text), mymeal.plan_in_use_at(mymeal.meal_plans, timestamptz),
  mymeal.meal_held_at(uuid, timestamptz) from public, anon, authenticated;

-- ---------- 0086, by the visit time ----------
create or replace function mymeal.admin_day_dishes(p_date date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to see the day' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(d), '[]') from (
    select p.household_id as "householdId", m.slot as meal, string_agg(distinct r.name, ', ') as dish,
      -- with two dishes and one on hold the cook still comes for the other
      bool_and(mymeal.meal_held_at(m.id, t.due)) as held
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id
    join mymeal.recipes r on r.id = m.recipe_id
    cross join lateral (select mymeal.meal_due_at(p.household_id, m.slot_date, m.slot) as due) t
    where m.slot_date = p_date and m.status <> 'skipped' and mymeal.plan_in_use_at(p, t.due)
    group by p.household_id, m.slot) d);
end;
$$;

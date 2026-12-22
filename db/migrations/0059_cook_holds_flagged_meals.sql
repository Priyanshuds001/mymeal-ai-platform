-- AC-PLN-24 and AC-ONB-26: the cook no longer sees a meal that is waiting to be cooked when (a) anyone eating it has no consent
-- on record, or (b) its week carries a safety flag and an eater's details changed after the meal was checked. A new check (a swap)
-- brings it back. Every cook read and action goes through this function. Served and past meals stay, so visit history is unchanged.
-- Consent is read from the record itself: mymeal.has_consent answers "no" whenever a cook is the caller.
create or replace function mymeal.cook_meals(p_cook uuid, p_day date)
returns table (meal_id uuid, household_id uuid, visit_start time, visit_end time)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select m.id, a.household_id, a.visit_start, a.visit_end
  from mymeal.assignments a
  left join mymeal.assignment_overrides o on o.assignment_id = a.id and o.day = p_day
  join mymeal.meal_plans p on p.household_id = a.household_id and p.status in ('confirmed', 'in_progress', 'completed')
  join mymeal.meals m on m.plan_id = p.id and m.slot_date = p_day and m.slot = any (a.meals)
  where a.status in ('accepted', 'active') and coalesce(o.cook_id, a.cook_id) = p_cook
    and a.start_date <= p_day and coalesce(a.end_date, 'infinity') >= p_day
    and not (
      m.slot_date >= mymeal.india_today() and m.status not in ('served', 'confirmed_eaten', 'partially_eaten', 'skipped')
      and (
        exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id
                and coalesce((select c.action from mymeal.consent_records c where c.profile_id = e.profile_id order by c.seq desc limit 1), '') <> 'given')
        or (p.open_unsafe_flags > 0 and (m.checked_at is null or exists (
              select 1 from mymeal.meal_eaters e join mymeal.health_profiles h on h.id = e.profile_id
              where e.meal_id = m.id and h.health_changed_at > m.checked_at)))
      )
    )
$$;

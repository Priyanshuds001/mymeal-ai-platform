-- Fix to the visit rule from 0052 (AC-ADX-02). A meal already marked served or eaten happened, even when the cook neither pressed
-- Start nor sent a log. Its start time is unknown, so it is left out instead of being counted as missed.
create or replace function mymeal._visit_timing(p_from date) returns table (cook_id uuid, household_id uuid, on_time boolean)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  with visits as (
    -- one visit for each home, day and meal; a day's replacement cook takes the visit over
    select distinct on (p.household_id, m.slot_date, m.slot)
           coalesce(o.cook_id, a.cook_id) as cook_id,
           p.household_id,
           m.slot_date,
           -- a booking for one meal has its own time; one that covers several is judged by each meal's usual time
           case when cardinality(a.meals) = 1 and a.visit_start is not null then a.visit_start
                else case m.slot when 'breakfast' then time '08:00' when 'lunch' then time '11:00' when 'snack' then time '16:00' else time '18:30' end
           end as start_time,
           (select min(e.created_at) from mymeal.meal_status_events e where e.meal_id = m.id and e.status = 'preparing') as started_at,
           m.status in ('served', 'confirmed_eaten', 'partially_eaten') or exists (select 1 from mymeal.visit_logs l where l.meal_id = m.id) as happened
      from mymeal.meals m
      join mymeal.meal_plans p on p.id = m.plan_id and p.status in ('confirmed', 'in_progress', 'completed')
      join mymeal.assignments a on a.household_id = p.household_id and a.cook_id is not null and m.slot = any (a.meals)
           and m.slot_date >= a.start_date and (a.end_date is null or m.slot_date <= a.end_date)
           and a.status in ('accepted', 'active', 'completed')
      left join mymeal.assignment_overrides o on o.assignment_id = a.id and o.day = m.slot_date
     where m.slot_date >= p_from and m.slot_date < (now() at time zone 'Asia/Kolkata')::date and m.status <> 'skipped'
     order by p.household_id, m.slot_date, m.slot, a.start_date desc
  )
  select v.cook_id, v.household_id,
         coalesce(v.started_at <= ((v.slot_date + v.start_time) at time zone 'Asia/Kolkata') + interval '15 minutes', false)
    from visits v where v.started_at is not null or not v.happened
$$;
revoke all on function mymeal._visit_timing(date) from public, anon, authenticated;

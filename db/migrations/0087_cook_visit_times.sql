-- A home has one assignment per meal, each with its own visit window, so the customer must see every visit, not only the first one found.
-- One visit reads "11:00 am to 12:00 pm"; several read as their start times: "8:00 am, 11:00 am and 6:30 pm".
create or replace function mymeal.my_cook() returns table (cook_name text, visit_times text, status text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  with held as (
    select a.id, a.cook_id, a.status, a.start_date, a.created_at, a.visit_start,
           coalesce(a.visit_times, to_char(a.visit_start, 'FMHH12:MI am') || ' to ' || to_char(a.visit_end, 'FMHH12:MI am')) as span,
           coalesce(a.visit_times, to_char(a.visit_start, 'FMHH12:MI am')) as starts
    from mymeal.assignments a
    where a.household_id in (select mymeal.my_households())
      and a.status in ('accepted', 'active') and mymeal.cook_on_duty(a.cook_id)
      and coalesce(a.end_date, 'infinity') >= mymeal.india_today()
  ), picked as (
    select cook_id, status from held order by (start_date <= mymeal.india_today()) desc, created_at desc, id limit 1
  ), visits as (
    select h.span, h.starts, min(h.visit_start) as at from held h join picked p on p.cook_id = h.cook_id group by h.span, h.starts
  )
  select u.full_name,
         (select case when count(*) = 1 then min(v.span)
                      else regexp_replace(string_agg(v.starts, ', ' order by v.at, v.starts), ', ([^,]*)$', ' and \1') end
          from visits v),
         p.status
  from picked p join mymeal.users u on u.id = p.cook_id
$$;

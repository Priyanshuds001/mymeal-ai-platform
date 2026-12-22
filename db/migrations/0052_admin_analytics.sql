-- Spec 018 part B, analytics (AC-ADX-06 to 08). Needs migrations 0001..0051.

-- Visits that were due from p_from up to yesterday, and whether each started in time. One rule for cook performance and analytics.
create function mymeal._visit_timing(p_from date) returns table (cook_id uuid, household_id uuid, on_time boolean)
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
           exists (select 1 from mymeal.visit_logs l where l.meal_id = m.id) as logged
      from mymeal.meals m
      join mymeal.meal_plans p on p.id = m.plan_id and p.status in ('confirmed', 'in_progress', 'completed')
      join mymeal.assignments a on a.household_id = p.household_id and a.cook_id is not null and m.slot = any (a.meals)
           and m.slot_date >= a.start_date and (a.end_date is null or m.slot_date <= a.end_date)
           and a.status in ('accepted', 'active', 'completed')
      left join mymeal.assignment_overrides o on o.assignment_id = a.id and o.day = m.slot_date
     where m.slot_date >= p_from and m.slot_date < (now() at time zone 'Asia/Kolkata')::date and m.status <> 'skipped'
     order by p.household_id, m.slot_date, m.slot, a.start_date desc
  )
  -- a visit logged without pressing Start has no start time to judge, so it is left out
  select v.cook_id, v.household_id,
         coalesce(v.started_at <= ((v.slot_date + v.start_time) at time zone 'Asia/Kolkata') + interval '15 minutes', false)
    from visits v where v.started_at is not null or not v.logged
$$;
revoke all on function mymeal._visit_timing(date) from public, anon, authenticated;

-- 0051's counts, now using the shared visit rule
create or replace function mymeal.admin_cook_performance() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare
  v_since timestamptz := now() - interval '30 days';
begin
  if not coalesce(mymeal.can('manage_cooks'), false) then
    raise exception 'not allowed to see cook performance' using errcode = 'insufficient_privilege';
  end if;
  return (
    with timed as (select * from mymeal._visit_timing((now() at time zone 'Asia/Kolkata')::date - 30))
    select coalesce(jsonb_agg(jsonb_build_object(
      'cookId', c.user_id, 'name', coalesce(u.full_name, 'Cook'), 'area', coalesce(c.area, ''),
      'due', (select count(*) from timed t where t.cook_id = c.user_id),
      'onTime', (select count(*) from timed t where t.cook_id = c.user_id and t.on_time),
      'late', (select count(*) from timed t where t.cook_id = c.user_id and not t.on_time),
      'declined', d.n,
      'asked', d.n + (select count(*) from mymeal.assignments a where a.cook_id = c.user_id and a.status <> 'needs_assignment' and a.created_at >= v_since),
      'tasteSum', (select coalesce(sum(r.taste), 0) from mymeal.meal_ratings r where r.cook_id = c.user_id and r.created_at >= v_since),
      'ratings', (select count(*) from mymeal.meal_ratings r where r.cook_id = c.user_id and r.created_at >= v_since),
      'issues', (select count(*) from mymeal.complaints x where x.cook_id = c.user_id and x.opened_at >= v_since),
      'safetyOpen', (select count(*) from mymeal.complaints x where x.cook_id = c.user_id and x.type = 'allergy_safety' and x.status = 'open'),
      'kinds', (select coalesce(jsonb_object_agg(k.type, k.n), '{}'::jsonb) from
                 (select x.type, count(*) as n from mymeal.complaints x where x.cook_id = c.user_id and x.opened_at >= v_since group by x.type) k)
    ) order by u.full_name, c.user_id), '[]'::jsonb)
      from mymeal.cook_profiles c
      join mymeal.users u on u.id = c.user_id
      cross join lateral (select count(*) as n from mymeal.audit_log l
                           where l.action = 'assignment_declined' and l.subject_user_id = c.user_id and l.created_at >= v_since) d
     where c.verification_status = 'approved' and c.removed_at is null
  );
end;
$$;

-- Totals only: no names, no home and no health detail (AC-ADX-07).
create function mymeal.admin_analytics(p_days integer) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from date;
  v_since timestamptz;
  v_out jsonb;
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations']), false) then
    raise exception 'not allowed to see analytics' using errcode = 'insufficient_privilege';
  end if;
  if p_days is null or p_days not in (30, 90, 365) then
    raise exception 'no such period' using errcode = 'invalid_parameter_value';
  end if;
  v_from := v_today - p_days;
  v_since := now() - make_interval(days => p_days);

  with served as (
    select distinct p.household_id, m.slot_date, m.slot
      from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
     where m.status in ('served', 'confirmed_eaten', 'partially_eaten') and m.slot_date <= v_today
  ),
  due as (
    select p.household_id, m.slot_date, m.slot,
           bool_or(m.status in ('served', 'confirmed_eaten', 'partially_eaten') or exists (select 1 from mymeal.visit_logs l where l.meal_id = m.id)) as logged
      from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id and p.status in ('confirmed', 'in_progress', 'completed')
     where m.slot_date >= v_from and m.slot_date < v_today and m.status <> 'skipped'
     group by p.household_id, m.slot_date, m.slot
  ),
  active as (select distinct household_id from mymeal.subscriptions where status = 'active'),
  old as (
    select h.id from mymeal.households h
     where h.created_at < now() - interval '90 days' and exists (select 1 from mymeal.subscriptions s where s.household_id = h.id)
  ),
  cooks as (
    select c.user_id, lower(btrim(coalesce(c.area, ''))) as key, btrim(coalesce(c.area, '')) as area, c.suspended,
           exists (select 1 from mymeal.assignments a where a.cook_id = c.user_id and a.status in ('accepted', 'active')
                    and (a.end_date is null or a.end_date >= v_today)) as booked
      from mymeal.cook_profiles c where c.verification_status = 'approved' and c.removed_at is null
  ),
  homes as (select h.id, lower(btrim(coalesce(h.area, ''))) as key, btrim(coalesce(h.area, '')) as area from mymeal.households h),
  timed as (select * from mymeal._visit_timing(v_from)),
  areas as (
    select key, max(area) as area from (
      select h.key, h.area from homes h where h.id in (select household_id from active)
      union all select c.key, c.area from cooks c
    ) x group by key
  )
  select jsonb_build_object(
    'households', (select count(*) from active),
    'cooksActive', (select count(*) from cooks where booked and not suspended),
    'cooksApproved', (select count(*) from cooks),
    'served', (select count(*) from served where slot_date >= v_from),
    'due', (select count(*) from due),
    'logged', (select count(*) from due where logged),
    'retentionOf', (select count(*) from old),
    'retained', (select count(*) from old where id in (select household_id from active)),
    'tasteSum', (select coalesce(sum(taste), 0) from mymeal.meal_ratings where created_at >= v_since),
    'ratings', (select count(*) from mymeal.meal_ratings where created_at >= v_since),
    'weeks', (select jsonb_agg(jsonb_build_object('monday', w.monday,
                'served', (select count(*) from served s where s.slot_date >= w.monday and s.slot_date < w.monday + 7)) order by w.monday)
                from (select date_trunc('week', v_today)::date - 7 * i as monday from generate_series(0, 4) i) w),
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(mo.first, 'YYYY-MM'),
                'households', (select count(distinct s.household_id) from served s
                                where s.slot_date >= mo.first and s.slot_date < (mo.first + interval '1 month')::date)) order by mo.first)
                from (select (date_trunc('month', v_today) - make_interval(months => i))::date as first from generate_series(0, 4) i) mo),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object(
                'area', ar.area,
                'households', (select count(*) from homes h where h.key = ar.key and h.id in (select household_id from active)),
                'cooks', (select count(*) from cooks c where c.key = ar.key),
                'due', (select count(*) from timed t join homes h on h.id = t.household_id where h.key = ar.key),
                'late', (select count(*) from timed t join homes h on h.id = t.household_id where h.key = ar.key and not t.on_time),
                'tasteSum', (select coalesce(sum(r.taste), 0) from mymeal.meal_ratings r join homes h on h.id = r.household_id where h.key = ar.key and r.created_at >= v_since),
                'ratings', (select count(*) from mymeal.meal_ratings r join homes h on h.id = r.household_id where h.key = ar.key and r.created_at >= v_since)
              ) order by ar.area), '[]'::jsonb) from areas ar)
  ) into v_out;
  return v_out;
end;
$$;

revoke all on function mymeal.admin_analytics(integer) from public, anon;
grant execute on function mymeal.admin_analytics(integer) to authenticated, service_role;

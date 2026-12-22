-- Spec 018 part A, cook performance (AC-ADX-01 to 04). Needs migrations 0001..0050.

-- Counts for each approved cook over the 30 days before today. Customer names and health details are never read.
create function mymeal.admin_cook_performance() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from date := (now() at time zone 'Asia/Kolkata')::date - 30;
  v_since timestamptz := now() - interval '30 days';
begin
  if not coalesce(mymeal.can('manage_cooks'), false) then
    raise exception 'not allowed to see cook performance' using errcode = 'insufficient_privilege';
  end if;
  return (
    with visits as (
      -- one visit for each home, day and meal; a day's replacement cook takes the visit over
      select distinct on (p.household_id, m.slot_date, m.slot)
             coalesce(o.cook_id, a.cook_id) as cook_id,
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
       where m.slot_date >= v_from and m.slot_date < v_today and m.status <> 'skipped'
       order by p.household_id, m.slot_date, m.slot, a.start_date desc
    ),
    timed as (
      -- a visit logged without pressing Start has no start time to judge, so it is left out
      select cook_id,
             coalesce(started_at <= ((slot_date + start_time) at time zone 'Asia/Kolkata') + interval '15 minutes', false) as on_time
        from visits where started_at is not null or not logged
    )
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

-- AC-ADX-04: fixed wording, so nothing about a customer can be put in it; one of each kind a day for a cook
create function mymeal.admin_send_cook_note(p_cook uuid, p_kind text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.can('manage_cooks'), false) then
    raise exception 'not allowed to message cooks' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('warning', 'tips') then
    raise exception 'no such message' using errcode = 'invalid_parameter_value';
  end if;
  -- the lock keeps two clicks at the same moment from sending twice
  perform 1 from mymeal.cook_profiles where user_id = p_cook and verification_status = 'approved' and removed_at is null for update;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  if exists (select 1 from mymeal.audit_log where action = 'cook_note_' || p_kind and subject_user_id = p_cook and created_at > now() - interval '1 day') then
    raise exception 'this message was already sent to them today' using errcode = 'unique_violation';
  end if;
  insert into mymeal.notifications (user_id, message)
  values (p_cook, case p_kind
    when 'warning' then 'A warning from the MyMeal team: recent visits or complaints need your attention. Please call operations.'
    else 'Tips from the MyMeal team: start each visit on time, follow the recipe quantities and keep the kitchen clean.' end);
  perform mymeal.audit_auth('cook_note_' || p_kind, p_cook, '{}'::jsonb);
end;
$$;

revoke all on function mymeal.admin_cook_performance(), mymeal.admin_send_cook_note(uuid, text) from public, anon;
grant execute on function mymeal.admin_cook_performance(), mymeal.admin_send_cook_note(uuid, text) to authenticated, service_role;

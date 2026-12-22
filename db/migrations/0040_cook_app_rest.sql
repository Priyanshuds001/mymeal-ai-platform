-- Spec 016 part A: the cook's schedule, availability, leave, ratings and reports. Tested by db/tests/cook_app_rest.test.sql.

create table mymeal.cook_leave (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  day date not null,
  reason text not null check (reason in ('Not well', 'Family', 'Travel', 'Other')),
  status text not null default 'requested' check (status in ('requested', 'approved', 'replacement_found', 'declined')),
  created_at timestamptz not null default now()
);
create unique index cook_leave_one_a_day on mymeal.cook_leave (cook_id, day) where status <> 'declined';

create table mymeal.cook_reports (
  id uuid primary key default gen_random_uuid(),
  report_no bigint generated always as identity,
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  household_id uuid references mymeal.households (id) on delete set null,
  complaint_id uuid references mymeal.complaints (id) on delete set null,
  topic text not null check (topic in ('household', 'pay', 'safety', 'app')),
  detail text not null check (char_length(detail) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);
create index on mymeal.cook_reports (cook_id, created_at desc);

alter table mymeal.cook_leave enable row level security;
alter table mymeal.cook_reports enable row level security;
create policy cook_leave_select on mymeal.cook_leave for select to authenticated
  using ((select mymeal.is_active()) and (cook_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations'])));
create policy cook_reports_select on mymeal.cook_reports for select to authenticated
  using ((select mymeal.is_active()) and (cook_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations'])));
revoke all on mymeal.cook_leave, mymeal.cook_reports from public, anon, authenticated;
grant select on mymeal.cook_leave, mymeal.cook_reports to authenticated;
grant all on mymeal.cook_leave, mymeal.cook_reports to service_role;

-- accepted homes come from the meals the cook holds; a request not yet answered is read from the assignment, without the family's name
create function mymeal.cook_schedule(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today(); v_days jsonb;
begin
  perform mymeal.cook_guard();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 41 or p_from < v_today - 62 or p_to > v_today + 120 then
    raise exception 'those days are not available' using errcode = 'invalid_parameter_value';
  end if;
  select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'leave', (select l.status from mymeal.cook_leave l where l.cook_id = auth.uid() and l.day = d.day and l.status <> 'declined'),
      'visits', (select coalesce(jsonb_agg(v.item order by v.start, v.slot), '[]') from (
          select c.visit_start as start, m.slot, jsonb_build_object('mealId', m.id, 'jobId', null, 'slot', m.slot, 'visitStart', c.visit_start,
              'householdId', c.household_id, 'code', mymeal.household_code(c.household_id), 'area', h.area, 'accepted', true,
              'people', (select count(*) from mymeal.meal_eaters e where e.meal_id = m.id),
              'upvas', mymeal.fasting_on(c.household_id, d.day) <> '[]'::jsonb) as item
          from mymeal.cook_meals(auth.uid(), d.day) c join mymeal.meals m on m.id = c.meal_id join mymeal.households h on h.id = c.household_id
          union all
          select a.visit_start, s.slot, jsonb_build_object('mealId', null, 'jobId', a.id, 'slot', s.slot, 'visitStart', a.visit_start,
              'householdId', null, 'code', mymeal.household_code(a.household_id), 'area', h.area, 'accepted', false,
              'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = a.household_id), 'upvas', false)
          from mymeal.assignments a join mymeal.households h on h.id = a.household_id, unnest(a.meals) s(slot)
          where a.cook_id = auth.uid() and a.status = 'requested' and a.start_date <= d.day and coalesce(a.end_date, 'infinity') >= d.day
        ) v)
    ) order by d.day)
  into v_days
  from (select g::date as day from generate_series(p_from, p_to, interval '1 day') g) d;
  return v_days;
end;
$$;

create function mymeal.cook_availability() returns text[]
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(array_agg(weekday || '-' || case start_time when '07:00' then 'morning' when '11:00' then 'afternoon' else 'evening' end order by weekday, start_time), '{}')
          from mymeal.availability where cook_id = auth.uid() and start_time in ('07:00', '11:00', '16:00'));
end;
$$;

create function mymeal.set_cook_availability(p_slots text[]) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_n integer;
begin
  perform mymeal.cook_guard();
  if p_slots is null or cardinality(p_slots) > 21 or exists (select 1 from unnest(p_slots) s where s is null or s !~ '^[0-6]-(morning|afternoon|evening)$') then
    raise exception 'the availability is not valid' using errcode = 'invalid_parameter_value';
  end if;
  delete from mymeal.availability where cook_id = auth.uid();
  insert into mymeal.availability (cook_id, weekday, start_time, end_time)
  select auth.uid(), split_part(s, '-', 1)::smallint,
         case split_part(s, '-', 2) when 'morning' then time '07:00' when 'afternoon' then time '11:00' else time '16:00' end,
         case split_part(s, '-', 2) when 'morning' then time '11:00' when 'afternoon' then time '16:00' else time '20:00' end
  from (select distinct unnest(p_slots) as s) x;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create function mymeal.request_cook_leave(p_days date[], p_reason text) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today(); v_n integer;
begin
  perform mymeal.cook_guard();
  if p_days is null or cardinality(p_days) not between 1 and 31 or p_reason is null or p_reason not in ('Not well', 'Family', 'Travel', 'Other')
     or exists (select 1 from unnest(p_days) d where d is null or d <= v_today or d > v_today + 90) then
    raise exception 'choose future days within three months and a reason' using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from mymeal.cook_leave where cook_id = auth.uid() and status <> 'declined' and day = any (p_days)) then
    raise exception 'you have already asked for one of those days' using errcode = 'unique_violation';
  end if;
  insert into mymeal.cook_leave (cook_id, day, reason) select auth.uid(), d, p_reason from (select distinct unnest(p_days) as d) x;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create function mymeal.cook_leave_list() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object('day', l.day, 'reason', l.reason, 'status', l.status,
            'visits', (select count(*) from mymeal.cook_meals(auth.uid(), l.day))) order by l.day), '[]')
          from mymeal.cook_leave l where l.cook_id = auth.uid() and l.day >= mymeal.india_today());
end;
$$;

-- household numbers, stars and tags only: the customer's written comment may mention health and stays in the database
create function mymeal.cook_ratings() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select jsonb_build_object(
      'count', count(cook_stars),
      'average', round(avg(cook_stars), 1),
      'taste', round(avg(taste), 1),
      'stars', jsonb_build_array(count(*) filter (where cook_stars = 5), count(*) filter (where cook_stars = 4), count(*) filter (where cook_stars = 3),
                                 count(*) filter (where cook_stars = 2), count(*) filter (where cook_stars = 1)),
      'recent', (select coalesce(jsonb_agg(x.item order by x.at desc), '[]') from (
          select r.created_at as at, jsonb_build_object('code', mymeal.household_code(r.household_id), 'stars', r.cook_stars, 'tags', r.tags) as item
          from mymeal.meal_ratings r where r.cook_id = auth.uid() and r.cook_stars is not null order by r.created_at desc limit 10) x))
    from mymeal.meal_ratings where cook_id = auth.uid());
end;
$$;

create function mymeal.cook_homes() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(distinct jsonb_build_object('id', a.household_id, 'code', mymeal.household_code(a.household_id), 'area', h.area)), '[]')
          from mymeal.assignments a join mymeal.households h on h.id = a.household_id
          where a.cook_id = auth.uid() and a.status in ('accepted', 'active') and coalesce(a.end_date, 'infinity') >= mymeal.india_today());
end;
$$;

create function mymeal.raise_cook_report(p_topic text, p_detail text, p_household uuid default null) returns bigint
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_detail text := btrim(coalesce(p_detail, '')); v_complaint uuid; v_no bigint;
begin
  perform mymeal.cook_guard();
  if p_topic is null or p_topic not in ('household', 'pay', 'safety', 'app') or char_length(v_detail) not between 1 and 500 then
    raise exception 'say what happened, in up to 500 letters' using errcode = 'invalid_parameter_value';
  end if;
  if p_household is not null and not exists (select 1 from mymeal.assignments where cook_id = auth.uid() and household_id = p_household
       and status in ('accepted', 'active') and coalesce(end_date, 'infinity') >= mymeal.india_today()) then
    raise exception 'that home is not yours' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from mymeal.cook_reports where cook_id = auth.uid() and created_at > now() - interval '1 day'
        and (topic = 'safety') = (p_topic = 'safety')) >= (case when p_topic = 'safety' then 20 else 5 end) then
    raise exception 'you have sent many reports today. Call the admin team' using errcode = 'check_violation';
  end if;
  if p_household is not null and p_topic in ('household', 'safety') then
    insert into mymeal.complaints (household_id, cook_id, type, priority, detail, in_safety_log, opened_by)
    values (p_household, auth.uid(), case when p_topic = 'safety' then 'allergy_safety' else 'other' end,
            case when p_topic = 'safety' then 'safety' else 'normal' end, v_detail, p_topic = 'safety', auth.uid())
    returning id into v_complaint;
  end if;
  insert into mymeal.cook_reports (cook_id, household_id, complaint_id, topic, detail)
  values (auth.uid(), p_household, v_complaint, p_topic, v_detail) returning report_no into v_no;
  return v_no;
end;
$$;

create function mymeal.cook_report_list() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object('no', r.report_no, 'topic', r.topic, 'detail', r.detail, 'area', h.area,
            'closed', coalesce(c.status, r.status) = 'closed') order by r.created_at desc), '[]')
          from mymeal.cook_reports r left join mymeal.households h on h.id = r.household_id left join mymeal.complaints c on c.id = r.complaint_id
          where r.cook_id = auth.uid());
end;
$$;

create or replace function mymeal.cook_me() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today();
begin
  perform mymeal.cook_guard();
  return (select jsonb_build_object(
      'name', u.full_name, 'area', cp.area, 'experienceYears', cp.experience_years, 'languages', cp.languages, 'skills', cp.skills, 'cuisines', cp.cuisines,
      'status', cp.verification_status,
      'homesToday', (select count(distinct c.household_id) from mymeal.cook_meals(u.id, v_today) c),
      'mealsThisWeek', (select count(*) from generate_series(date_trunc('week', v_today)::date, date_trunc('week', v_today)::date + 6, '1 day') d,
                        lateral mymeal.cook_meals(u.id, d::date) c),
      'availableDays', (select coalesce(jsonb_agg(distinct a.weekday order by a.weekday), '[]') from mymeal.availability a where a.cook_id = u.id),
      'leaveRequests', (select count(*) from mymeal.cook_leave l where l.cook_id = u.id and l.day >= v_today and l.status <> 'declined'),
      'rating', (select round(avg(cook_stars), 1) from mymeal.meal_ratings r where r.cook_id = u.id),
      'reviews', (select count(cook_stars) from mymeal.meal_ratings r where r.cook_id = u.id))
    from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id where u.id = auth.uid());
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['cook_schedule(date,date)', 'cook_availability()', 'set_cook_availability(text[])', 'request_cook_leave(date[],text)', 'cook_leave_list()',
                           'cook_ratings()', 'cook_homes()', 'raise_cook_report(text,text,uuid)', 'cook_report_list()'] loop
    execute format('revoke all on function mymeal.%s from public, anon', f);
    execute format('grant execute on function mymeal.%s to authenticated, service_role', f);
  end loop;
end;
$$;

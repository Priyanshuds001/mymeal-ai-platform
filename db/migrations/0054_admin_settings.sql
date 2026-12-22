-- Spec 018 part C (AC-ADX-09 to 14): service areas, visit limits, plan prices and trial days. Super admin only, every change
-- audit-logged. No money moves and billing enforcement is not switched on here.

create table mymeal.service_areas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  pin_codes text[] not null default '{}',
  capacity integer not null default 0 check (capacity between 0 and 1000),
  status text not null default 'not_launched' check (status in ('open', 'waitlist', 'not_launched'))
);
create unique index service_areas_name on mymeal.service_areas (lower(name));
alter table mymeal.service_areas enable row level security;
revoke all on mymeal.service_areas from public, anon, authenticated;
grant all on mymeal.service_areas to service_role;

create table mymeal.visit_rules (
  only_row boolean primary key default true check (only_row),
  late_minutes integer not null default 15 check (late_minutes between 5 and 60),
  no_show_minutes integer not null default 60 check (no_show_minutes <= 240),
  check (no_show_minutes >= late_minutes + 5)
);
insert into mymeal.visit_rules default values;
alter table mymeal.visit_rules enable row level security;
revoke all on mymeal.visit_rules from public, anon, authenticated;
grant all on mymeal.visit_rules to service_role;

create function mymeal._require_super() returns void
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then
    raise exception 'only a super admin can use settings' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke all on function mymeal._require_super() from public, anon, authenticated;

-- Operations today needs the two limits, and nothing else from settings
create function mymeal.visit_limits() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations', 'support', 'ai_quality', 'dietitian']), false) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return (select jsonb_build_object('late', late_minutes, 'noShow', no_show_minutes) from mymeal.visit_rules);
end;
$$;

-- the on-time figure uses the saved late limit (AC-ADX-02, 11)
create or replace function mymeal._visit_timing(p_from date) returns table (cook_id uuid, household_id uuid, on_time boolean)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  with visits as (
    select distinct on (p.household_id, m.slot_date, m.slot)
           coalesce(o.cook_id, a.cook_id) as cook_id, p.household_id, m.slot_date,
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
         coalesce(v.started_at <= ((v.slot_date + v.start_time) at time zone 'Asia/Kolkata') + make_interval(mins => r.late_minutes), false)
    from visits v cross join mymeal.visit_rules r where v.started_at is not null or not v.happened
$$;
revoke all on function mymeal._visit_timing(date) from public, anon, authenticated;

create function mymeal.admin_settings() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  return jsonb_build_object(
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'pins', s.pin_codes, 'capacity', s.capacity, 'status', s.status,
                'cooks', (select count(*) from mymeal.cook_profiles c where c.verification_status = 'approved' and c.removed_at is null
                           and lower(btrim(coalesce(c.area, ''))) = lower(s.name))) order by s.name), '[]'::jsonb) from mymeal.service_areas s),
    'rules', (select jsonb_build_object('late', late_minutes, 'noShow', no_show_minutes) from mymeal.visit_rules),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'pricePaise', price_paise, 'active', active)), '[]'::jsonb) from mymeal.plan_prices),
    'trialDays', (select trial_days from mymeal.billing_settings),
    -- counts only: how many people's newest consent record says given
    'consent', jsonb_build_object(
      'people', (select count(*) from mymeal.health_profiles),
      'accepted', (select count(*) from mymeal.health_profiles h where mymeal.has_consent(h.id))),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('code', mymeal.household_code(h.id), 'home', h.name, 'kind', r.kind, 'askedAt', r.requested_at)
                  order by r.requested_at), '[]'::jsonb)
                   from mymeal.data_requests r join mymeal.households h on h.id = r.household_id where r.status = 'requested'));
end;
$$;

create function mymeal.admin_save_area(p_id uuid, p_name text, p_pins text[], p_capacity integer, p_status text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  perform mymeal._require_super();
  if char_length(v_name) not between 1 and 60 then raise exception 'give the area a name' using errcode = 'invalid_parameter_value'; end if;
  if coalesce(cardinality(p_pins), 0) > 30 or exists (select 1 from unnest(p_pins) x where x is null or x !~ '^[1-9][0-9]{5}$') then
    raise exception 'give pin codes of six digits' using errcode = 'invalid_parameter_value';
  end if;
  if p_capacity is null or p_capacity not between 0 and 1000 then raise exception 'give a cook capacity from 0 to 1000' using errcode = 'invalid_parameter_value'; end if;
  if p_status is null or p_status not in ('open', 'waitlist', 'not_launched') then raise exception 'no such status' using errcode = 'invalid_parameter_value'; end if;
  if p_id is null then
    insert into mymeal.service_areas (name, pin_codes, capacity, status) values (v_name, coalesce(p_pins, '{}'), p_capacity, p_status) returning id into v_id;
    perform mymeal._admin_audit('settings_area_added', null, null, v_name);
  else
    update mymeal.service_areas set name = v_name, pin_codes = coalesce(p_pins, '{}'), capacity = p_capacity, status = p_status where id = p_id returning id into v_id;
    if v_id is null then raise exception 'no such area' using errcode = 'no_data_found'; end if;
    perform mymeal._admin_audit('settings_area_saved', null, null, v_name || ': ' || p_status || ', capacity ' || p_capacity);
  end if;
  return v_id;
end;
$$;

-- "Save changes": the open switches of the areas that were on the screen, and the two limits
create function mymeal.admin_save_settings(p_open uuid[], p_shown uuid[], p_late integer, p_no_show integer) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  if p_late is null or p_late not between 5 and 60 then raise exception 'give a late limit from 5 to 60 minutes' using errcode = 'invalid_parameter_value'; end if;
  if p_no_show is null or p_no_show > 240 or p_no_show < p_late + 5 then
    raise exception 'give a no show limit after the late limit, up to 240 minutes' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.visit_rules set late_minutes = p_late, no_show_minutes = p_no_show where only_row;
  update mymeal.service_areas set status = 'open' where id = any (coalesce(p_open, '{}')) and id = any (coalesce(p_shown, '{}')) and status <> 'open';
  update mymeal.service_areas set status = 'waitlist' where id = any (coalesce(p_shown, '{}')) and not id = any (coalesce(p_open, '{}')) and status = 'open';
  perform mymeal._admin_audit('settings_saved', null, null, 'late ' || p_late || ' min, no show ' || p_no_show || ' min, open areas: '
    || coalesce((select string_agg(name, ', ' order by name) from mymeal.service_areas where status = 'open'), 'none'));
end;
$$;

-- AC-ADX-10: invoices and payments already made keep their own amounts
create function mymeal.admin_save_prices(p_prices jsonb, p_trial_days integer) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  r record;
begin
  perform mymeal._require_super();
  if p_trial_days is null or p_trial_days not between 1 and 60 then raise exception 'give trial days from 1 to 60' using errcode = 'invalid_parameter_value'; end if;
  for r in select * from jsonb_to_recordset(coalesce(p_prices, '[]'::jsonb)) as x(kind text, "pricePaise" bigint, active boolean) loop
    if r.kind is null or r.kind not in ('daily', 'weekly', 'monthly') then raise exception 'no such plan' using errcode = 'invalid_parameter_value'; end if;
    if r."pricePaise" is null then
      if coalesce(r.active, false) then raise exception 'give a price before turning a plan on' using errcode = 'invalid_parameter_value'; end if;
      delete from mymeal.plan_prices where kind = r.kind;
    else
      if r."pricePaise" not between 1 and 10000000 then raise exception 'give a price up to 100000 rupees' using errcode = 'invalid_parameter_value'; end if;
      insert into mymeal.plan_prices (kind, price_paise, active) values (r.kind, r."pricePaise", coalesce(r.active, false))
        on conflict (kind) do update set price_paise = excluded.price_paise, active = excluded.active;
    end if;
  end loop;
  update mymeal.billing_settings set trial_days = p_trial_days where only_row;
  perform mymeal._admin_audit('settings_prices_saved', null, null, 'trial ' || p_trial_days || ' days, plans: '
    || coalesce((select string_agg(kind || ' ' || price_paise || case when active then ' on' else ' off' end, ', ' order by kind) from mymeal.plan_prices), 'none'));
end;
$$;

revoke all on function mymeal.visit_limits(), mymeal.admin_settings(), mymeal.admin_save_area(uuid, text, text[], integer, text),
  mymeal.admin_save_settings(uuid[], uuid[], integer, integer), mymeal.admin_save_prices(jsonb, integer) from public, anon;
grant execute on function mymeal.visit_limits(), mymeal.admin_settings(), mymeal.admin_save_area(uuid, text, text[], integer, text),
  mymeal.admin_save_settings(uuid[], uuid[], integer, integer), mymeal.admin_save_prices(jsonb, integer) to authenticated, service_role;

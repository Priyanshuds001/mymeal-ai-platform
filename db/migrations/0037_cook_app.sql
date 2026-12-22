-- Spec 008: what the cook app reads and writes. A cook never reads health tables; these functions return only what cooking needs
-- (names, fasting days, the allergy list by name, the address after accepting) and are the only way a cook writes a log.
-- Tested by db/tests/cook_app.test.sql.

create table mymeal.visit_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  meal_id uuid not null unique references mymeal.meals (id) on delete cascade,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  cook_id uuid not null references mymeal.users (id),
  log jsonb not null,
  unchecked text[] not null default '{}',
  uploaded_at timestamptz not null default now()
);
create index on mymeal.visit_logs (cook_id, uploaded_at desc);
create index on mymeal.visit_logs (household_id);

create table mymeal.leftover_entries (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references mymeal.visit_logs (id) on delete cascade,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  profile_id uuid references mymeal.health_profiles (id) on delete cascade,   -- null = "Not sure"
  dish text not null check (char_length(dish) between 1 and 80),
  portion numeric not null check (portion > 0 and portion <= 50)
);
create index on mymeal.leftover_entries (log_id);
create index on mymeal.leftover_entries (household_id);

alter table mymeal.visit_logs enable row level security;
alter table mymeal.leftover_entries enable row level security;
create policy visit_logs_select on mymeal.visit_logs for select to authenticated
  using ((select mymeal.is_active()) and (cook_id = auth.uid() or household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations'])));
create policy leftover_entries_select on mymeal.leftover_entries for select to authenticated
  using ((select mymeal.is_active()) and (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations'])));
revoke all on mymeal.visit_logs, mymeal.leftover_entries from public, anon, authenticated;
grant select on mymeal.visit_logs, mymeal.leftover_entries to authenticated;
grant all on mymeal.visit_logs, mymeal.leftover_entries to service_role;

-- ---------- helpers (not callable by apps) ----------
create function mymeal.cook_guard() returns void
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = auth.uid() and u.role = 'cook' and u.active and not cp.suspended and cp.removed_at is null) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- the meals a cook holds on one day: their accepted homes, less days given to someone else, plus days given to them
create function mymeal.cook_meals(p_cook uuid, p_day date)
returns table (meal_id uuid, household_id uuid, visit_start time, visit_end time)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select m.id, a.household_id, a.visit_start, a.visit_end
  from mymeal.assignments a
  left join mymeal.assignment_overrides o on o.assignment_id = a.id and o.day = p_day
  join mymeal.meal_plans p on p.household_id = a.household_id and p.status in ('confirmed', 'in_progress', 'completed')
  join mymeal.meals m on m.plan_id = p.id and m.slot_date = p_day and m.slot = any (a.meals)
  where a.status in ('accepted', 'active') and coalesce(o.cook_id, a.cook_id) = p_cook
    and a.start_date <= p_day and coalesce(a.end_date, 'infinity') >= p_day
$$;

create function mymeal.household_code(p_household uuid) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'H-' || upper(left(replace(p_household::text, '-', ''), 4))
$$;

create function mymeal.fasting_on(p_household uuid, p_day date) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('name', hp.name, 'type', f.fasting_type, 'rockSalt', f.rock_salt)), '[]')
  from mymeal.fasting_days f join mymeal.health_profiles hp on hp.id = f.profile_id
  where hp.household_id = p_household and f.status = 'active'
    and (f.on_date = p_day or (f.kind = 'weekday' and f.weekday = extract(isodow from p_day)::int - 1))
$$;

-- allergy names only, never severity (AC-COOK-02)
create function mymeal.avoid_list(p_household uuid) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_agg(distinct x.name), '[]') from (
    select lower(coalesce(nullif(btrim(al.typed_text), ''), al.allergen)) as name
    from mymeal.allergies al join mymeal.health_profiles hp on hp.id = al.profile_id
    where hp.household_id = p_household
  ) x
$$;

-- ---------- reads ----------
create function mymeal.cook_today(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_day date := coalesce(p_day, mymeal.india_today()); v_visits jsonb;
begin
  perform mymeal.cook_guard();
  if v_day < mymeal.india_today() - 7 or v_day > mymeal.india_today() + 14 then
    raise exception 'that day is not available' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'mealId', m.id, 'slot', m.slot, 'status', m.status, 'visitStart', c.visit_start, 'visitEnd', c.visit_end,
      'householdId', c.household_id, 'code', mymeal.household_code(c.household_id), 'householdName', h.name, 'area', h.area,
      'dish', coalesce(r.name, ''),
      'members', (select coalesce(jsonb_agg(hp.name order by hp.created_at, hp.name), '[]') from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id where e.meal_id = m.id),
      'avoid', mymeal.avoid_list(c.household_id),
      'fasting', mymeal.fasting_on(c.household_id, v_day),
      'logged', exists (select 1 from mymeal.visit_logs l where l.meal_id = m.id)
    ) order by c.visit_start, array_position(array['breakfast', 'lunch', 'snack', 'dinner'], m.slot), h.name), '[]')
  into v_visits
  from mymeal.cook_meals(auth.uid(), v_day) c
  join mymeal.meals m on m.id = c.meal_id
  join mymeal.households h on h.id = c.household_id
  left join mymeal.recipes r on r.id = m.recipe_id;
  return jsonb_build_object('day', v_day, 'visits', v_visits,
    'newRequests', (select count(*) from mymeal.assignments where cook_id = auth.uid() and status = 'requested'));
end;
$$;

create function mymeal.cook_visit(p_meal uuid) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; c record; h mymeal.households; v_total numeric;
begin
  perform mymeal.cook_guard();
  select * into m from mymeal.meals where id = p_meal;
  select * into c from mymeal.cook_meals(auth.uid(), m.slot_date) x where x.meal_id = p_meal;
  if m.id is null or c.meal_id is null or m.slot_date < mymeal.india_today() - 7 or m.slot_date > mymeal.india_today() + 1 then
    raise exception 'this visit is not yours' using errcode = 'insufficient_privilege';
  end if;
  select * into h from mymeal.households where id = c.household_id;
  select coalesce(sum(portion), 0) into v_total from mymeal.meal_eaters where meal_id = p_meal;
  return jsonb_build_object(
    'mealId', m.id, 'day', m.slot_date, 'slot', m.slot, 'status', m.status, 'changed', m.changed_after_confirm,
    'visitStart', c.visit_start, 'visitEnd', c.visit_end,
    'householdId', h.id, 'code', mymeal.household_code(h.id), 'householdName', h.name, 'area', h.area,
    'address', (select jsonb_build_object('line', address_line, 'notes', access_notes) from mymeal.household_addresses where household_id = h.id),
    'recipe', (select jsonb_build_object('name', r.name, 'method', r.method, 'minutes', r.prep_minutes, 'prep', r.special_prep, 'oil', r.oil_level, 'spice', r.spice, 'packed', r.packed)
               from mymeal.recipes r where r.id = m.recipe_id),
    'ingredients', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'grams', round(ri.grams * v_total)) order by ri.grams desc, i.name), '[]')
                    from mymeal.recipe_ingredients ri join mymeal.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = m.recipe_id),
    'eaters', (select coalesce(jsonb_agg(jsonb_build_object('id', hp.id, 'name', hp.name, 'portion', e.portion) order by hp.created_at, hp.name), '[]')
               from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id where e.meal_id = m.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', hp.id, 'name', hp.name) order by hp.created_at, hp.name), '[]')
                from mymeal.health_profiles hp where hp.household_id = h.id),
    -- the meal the same home had before this one today: its leftovers are step 1 of the log
    'previous', (select jsonb_build_object('slot', q.slot, 'dish', r.name)
                 from mymeal.meals q join mymeal.recipes r on r.id = q.recipe_id
                 where q.plan_id = m.plan_id and q.slot_date = m.slot_date and q.status <> 'skipped'
                   and array_position(array['breakfast', 'lunch', 'snack', 'dinner'], q.slot) < array_position(array['breakfast', 'lunch', 'snack', 'dinner'], m.slot)
                 order by array_position(array['breakfast', 'lunch', 'snack', 'dinner'], q.slot) desc limit 1),
    'avoid', mymeal.avoid_list(h.id),
    'fasting', mymeal.fasting_on(h.id, m.slot_date),
    'logged', exists (select 1 from mymeal.visit_logs l where l.meal_id = m.id));
end;
$$;

-- job cards: household number and area only until accepted (AC-COOK-11)
create function mymeal.cook_jobs() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'status', a.status, 'code', mymeal.household_code(a.household_id), 'area', h.area,
      'name', case when a.status in ('accepted', 'active') then h.name end,
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', a.meals, 'start', a.start_date, 'end', a.end_date, 'visitStart', a.visit_start, 'visitEnd', a.visit_end,
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'fasting', exists (select 1 from mymeal.fasting_days f join mymeal.health_profiles hp on hp.id = f.profile_id where hp.household_id = h.id and f.status = 'active')
    ) order by a.start_date, a.id), '[]')
    from mymeal.assignments a join mymeal.households h on h.id = a.household_id
    where a.cook_id = auth.uid() and a.status in ('requested', 'accepted', 'active', 'paused', 'completed'));
end;
$$;

create function mymeal.cook_me() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today();
begin
  perform mymeal.cook_guard();
  return (select jsonb_build_object(
      'name', u.full_name, 'area', cp.area, 'experienceYears', cp.experience_years, 'languages', cp.languages, 'skills', cp.skills, 'cuisines', cp.cuisines,
      'status', cp.verification_status,
      'homesToday', (select count(distinct c.household_id) from mymeal.cook_meals(u.id, v_today) c),
      'mealsThisWeek', (select count(*) from generate_series(date_trunc('week', v_today)::date, date_trunc('week', v_today)::date + 6, '1 day') d,
                        lateral mymeal.cook_meals(u.id, d::date) c))
    from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id where u.id = auth.uid());
end;
$$;

-- ---------- writes ----------
create function mymeal.cook_start_meal(p_meal uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; c record;
begin
  perform mymeal.cook_guard();
  select * into m from mymeal.meals where id = p_meal for update;
  select * into c from mymeal.cook_meals(auth.uid(), mymeal.india_today()) x where x.meal_id = p_meal;
  if c.meal_id is null then raise exception 'this visit is not yours today' using errcode = 'insufficient_privilege'; end if;
  if m.status in ('preparing', 'prepared') then return m.status; end if;
  if m.status not in ('scheduled', 'cook_accepted') then raise exception 'this meal cannot be started' using errcode = 'check_violation'; end if;
  if (now() at time zone 'Asia/Kolkata') > (m.slot_date + c.visit_end) + interval '60 minutes' then
    raise exception 'the time for this meal is over' using errcode = 'check_violation';
  end if;
  update mymeal.meals set status = 'preparing' where id = m.id;
  insert into mymeal.meal_status_events (meal_id, status, actor_id) values (m.id, 'preparing', auth.uid());
  return 'preparing';
end;
$$;

-- AC-COOK-23 to 37. One log for one meal; the phone's own id makes a retry harmless.
create function mymeal.cook_save_log(p_client_id uuid, p_meal uuid, p_log jsonb) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals; c record; v_old mymeal.visit_logs; v_log uuid; r jsonb; v_dish text; v_recipe text; v_who jsonb; v_n integer; v_person uuid;
  v_ingredient text; v_level text; v_unchecked text[] := '{}'; v_not_saved text[] := '{}'; v_note text; v_type text;
begin
  perform mymeal.cook_guard();
  if p_client_id is null or jsonb_typeof(p_log) is distinct from 'object' or pg_column_size(p_log) > 20000 then
    raise exception 'the log is not valid' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_old from mymeal.visit_logs where client_id = p_client_id;
  if found then
    if v_old.cook_id <> auth.uid() or v_old.meal_id <> p_meal then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
    return jsonb_build_object('status', 'saved', 'unchecked', to_jsonb(v_old.unchecked), 'stockNotSaved', '[]'::jsonb);
  end if;
  select * into m from mymeal.meals where id = p_meal for update;
  select * into c from mymeal.cook_meals(auth.uid(), m.slot_date) x where x.meal_id = p_meal;
  if c.meal_id is null or m.slot_date > mymeal.india_today() then raise exception 'this visit is not yours' using errcode = 'insufficient_privilege'; end if;
  if m.status = 'skipped' then raise exception 'this meal was skipped' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.meal_status_events e where e.meal_id = p_meal and e.status = 'preparing' and e.actor_id = auth.uid()) then
    raise exception 'start the meal first' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.visit_logs where meal_id = p_meal) then raise exception 'this meal is already logged' using errcode = 'unique_violation'; end if;
  if jsonb_typeof(coalesce(p_log->'made', '[]')) <> 'array' or jsonb_typeof(coalesce(p_log->'leftovers', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p_log->'stock', '[]')) <> 'array' or jsonb_typeof(coalesce(p_log->'tags', '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_log->'made', '[]')) > 40 or jsonb_array_length(coalesce(p_log->'leftovers', '[]')) > 40
     or jsonb_array_length(coalesce(p_log->'stock', '[]')) > 100 or char_length(coalesce(p_log->>'note', '')) > 500 then
    raise exception 'the log is not valid' using errcode = 'invalid_parameter_value';
  end if;
  select name into v_recipe from mymeal.recipes where id = m.recipe_id;

  -- AC-COOK-28, 29: only the planned dish, for the people it was checked for, counts as checked. There is no dish library with
  -- ingredients yet, so nothing else can be put through the safety rules and it is kept as "not checked".
  for r in select * from jsonb_array_elements(coalesce(p_log->'made', '[]')) loop
    v_dish := btrim(coalesce(r->>'name', ''));
    if char_length(v_dish) not between 1 and 80 then raise exception 'the log is not valid' using errcode = 'invalid_parameter_value'; end if;
    if m.checked_at is null or lower(v_dish) is distinct from lower(v_recipe)
       or exists (select 1 from jsonb_array_elements_text(coalesce(r->'for', '[]')) w
                  where not exists (select 1 from mymeal.meal_eaters e where e.meal_id = p_meal and e.profile_id::text = w)) then
      v_unchecked := v_unchecked || v_dish;
    end if;
  end loop;

  insert into mymeal.visit_logs (client_id, meal_id, household_id, cook_id, log, unchecked)
  values (p_client_id, p_meal, c.household_id, auth.uid(), p_log, v_unchecked) returning id into v_log;

  for r in select * from jsonb_array_elements(coalesce(p_log->'leftovers', '[]')) loop
    v_who := coalesce(r->'by', '[]');
    v_n := jsonb_array_length(v_who);
    if v_n = 0 or coalesce((r->>'halves')::int, 0) not between 1 and 100 then raise exception 'say what was left and who left it' using errcode = 'invalid_parameter_value'; end if;
    for v_dish in select jsonb_array_elements_text(v_who) loop
      v_person := null;
      if v_dish <> 'unsure' then
        select id into v_person from mymeal.health_profiles where id::text = v_dish and household_id = c.household_id;
        if v_person is null then raise exception 'that person is not in this home' using errcode = 'invalid_parameter_value'; end if;
      end if;
      insert into mymeal.leftover_entries (log_id, household_id, meal_id, profile_id, dish, portion)
      values (v_log, c.household_id, p_meal, v_person, btrim(r->>'dish'), (r->>'halves')::numeric / 2 / v_n);
    end loop;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_log->'stock', '[]')) loop
    v_level := case r->>'level' when 'Finished' then 'finished' when 'Almost gone' then 'almost_gone' when 'Low' then 'low' when 'Half' then 'half' when 'Full' then 'full' end;
    if v_level is null then raise exception 'the log is not valid' using errcode = 'invalid_parameter_value'; end if;
    v_ingredient := null;
    select id into v_ingredient from mymeal.ingredients where id = r->>'item' or lower(name) = lower(btrim(r->>'item')) order by (id = r->>'item') desc limit 1;
    if v_ingredient is null then v_not_saved := v_not_saved || (r->>'item');
    else insert into mymeal.stock_levels (household_id, ingredient_id, level, checked_by) values (c.household_id, v_ingredient, v_level, auth.uid());
    end if;
  end loop;

  -- AC-COOK-32: these two tags are the only way a log alerts the admin team
  v_note := btrim(coalesce(p_log->>'note', ''));
  for v_dish in select jsonb_array_elements_text(coalesce(p_log->'tags', '[]')) loop
    if v_dish in ('Someone unwell', 'Complaint') then
      v_type := case when v_dish = 'Someone unwell' or v_note ~* 'allerg' then 'allergy_safety' else 'other' end;
      insert into mymeal.complaints (household_id, cook_id, type, detail)
      values (c.household_id, auth.uid(), v_type, left(v_dish || ' (from the meal log)' || case when v_note = '' then '' else ': ' || v_note end, 600));
    end if;
  end loop;

  return jsonb_build_object('status', 'saved', 'unchecked', to_jsonb(v_unchecked), 'stockNotSaved', to_jsonb(v_not_saved));
end;
$$;

-- AC-COOK-38 to 40. Served only after the meal was started and logged; after that the cook cannot change it.
create function mymeal.cook_serve_meal(p_meal uuid, p_served boolean, p_portions boolean, p_kitchen boolean, p_note text default null) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; c record; v_owner uuid; v_note text := btrim(coalesce(p_note, ''));
begin
  perform mymeal.cook_guard();
  select * into m from mymeal.meals where id = p_meal for update;
  select * into c from mymeal.cook_meals(auth.uid(), m.slot_date) x where x.meal_id = p_meal;
  if c.meal_id is null then raise exception 'this visit is not yours' using errcode = 'insufficient_privilege'; end if;
  if m.status = 'served' then return 'served'; end if;
  if m.status not in ('preparing', 'prepared') or not exists (select 1 from mymeal.visit_logs where meal_id = p_meal) then
    raise exception 'start and log the meal first' using errcode = 'check_violation';
  end if;
  if not (coalesce(p_served, false) and coalesce(p_portions, false) and coalesce(p_kitchen, false)) or char_length(v_note) > 300 then
    raise exception 'confirm all three checks' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.meals set status = 'served' where id = m.id;
  insert into mymeal.meal_status_events (meal_id, status, actor_id) values (m.id, 'served', auth.uid());
  select owner_id into v_owner from mymeal.households where id = c.household_id;
  insert into mymeal.notifications (user_id, message)
  values (v_owner, 'Your ' || m.slot || ' is served. Please confirm what was eaten.' || case when v_note = '' then '' else ' Note from your cook: ' || v_note end);
  return 'served';
end;
$$;

revoke execute on function mymeal.cook_guard(), mymeal.cook_meals(uuid, date), mymeal.household_code(uuid), mymeal.fasting_on(uuid, date), mymeal.avoid_list(uuid)
  from public, anon, authenticated;
revoke execute on function mymeal.cook_today(date), mymeal.cook_visit(uuid), mymeal.cook_jobs(), mymeal.cook_me(), mymeal.cook_start_meal(uuid),
  mymeal.cook_save_log(uuid, uuid, jsonb), mymeal.cook_serve_meal(uuid, boolean, boolean, boolean, text) from public, anon;
grant execute on function mymeal.cook_today(date), mymeal.cook_visit(uuid), mymeal.cook_jobs(), mymeal.cook_me(), mymeal.cook_start_meal(uuid),
  mymeal.cook_save_log(uuid, uuid, jsonb), mymeal.cook_serve_meal(uuid, boolean, boolean, boolean, text) to authenticated, service_role;

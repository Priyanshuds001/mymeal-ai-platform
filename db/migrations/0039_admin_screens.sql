-- Spec 007 part A, part 2: what the admin screens read and the writes that had no safe path yet.
-- Verification checks, assigning a home meal by meal, replacing a cook, stopping one assignment and resetting a PIN each
-- change several rows or need an audit row (AC-ADM-02), so each is one function. Tested by db/tests/admin_screens.test.sql.

-- ---------- reads ----------
-- What the screens need about each home. No names of people, conditions or severities: the avoid list is allergy names only.
create function mymeal.admin_homes() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to see homes for assignment' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'code', mymeal.household_code(h.id), 'name', h.name, 'area', h.area,
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', (select coalesce(jsonb_agg(distinct mm.meal_slot), '[]') from mymeal.member_meals mm
                join mymeal.health_profiles hp on hp.id = mm.profile_id where hp.household_id = h.id and mm.eats_at_home),
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'startDate', (select max(p.start_date) from mymeal.meal_plans p where p.household_id = h.id),
      'planKind', (select s.plan_kind from mymeal.subscriptions s where s.household_id = h.id order by s.created_at desc limit 1)
    ) order by h.name, h.id), '[]')
    from mymeal.households h
    -- a home whose service has ended and has no live assignment is not waiting for a cook
    where exists (select 1 from mymeal.assignments a where a.household_id = h.id and a.status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused'))
       or not exists (select 1 from mymeal.subscriptions s where s.household_id = h.id)
       or exists (select 1 from mymeal.subscriptions s where s.household_id = h.id and s.status in ('pending_payment', 'active', 'paused')));
end;
$$;

create function mymeal.admin_logs(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to see meal logs' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'householdId', v.household_id, 'date', m.slot_date, 'meal', m.slot, 'cookId', v.cook_id, 'at', v.uploaded_at,
      'dishes', (select coalesce(jsonb_agg(x ->> 'name'), '[]') from jsonb_array_elements(coalesce(v.log -> 'made', '[]')) x)
    )), '[]')
    from mymeal.visit_logs v join mymeal.meals m on m.id = v.meal_id
    where m.slot_date between p_from and p_to);
end;
$$;

create function mymeal.cook_pin_info(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  return (select jsonb_build_object('name', sign_in_name, 'updatedAt', updated_at) from mymeal.cook_credentials where user_id = p_user);
end;
$$;

-- ---------- writes ----------
-- a new PIN under the same sign-in name; set_cook_pin clears lockouts, ends sessions and writes the audit row (AC-ADM-19)
create function mymeal.reset_cook_pin(p_user uuid, p_pin text) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_name text;
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  select sign_in_name into v_name from mymeal.cook_credentials where user_id = p_user;
  if v_name is null then select full_name into v_name from mymeal.users where id = p_user and role = 'cook'; end if;
  perform mymeal.set_cook_pin(p_user, v_name, p_pin);
  return v_name;
end;
$$;

-- mark one verification check; the application steps forward on its own as the checks behind each step are done
create function mymeal.set_cook_check(p_cook uuid, p_check text, p_state text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_docs jsonb; v_status text; v_done text[];
begin
  if not mymeal.can('review_cooks') then
    raise exception 'not allowed to review cooks' using errcode = 'insufficient_privilege';
  end if;
  if p_check not in ('photo_id', 'address_proof', 'police', 'food_certificate', 'hygiene', 'references')
     or p_state not in ('done', 'in_progress', 'not_started') then
    raise exception 'that check does not exist' using errcode = 'invalid_parameter_value';
  end if;
  select documents, verification_status into v_docs, v_status from mymeal.cook_profiles where user_id = p_cook for update;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;

  select coalesce(jsonb_agg(d), '[]') into v_docs
    from jsonb_array_elements(case when jsonb_typeof(v_docs) = 'array' then v_docs else '[]' end) d
    where d ->> 'key' is distinct from p_check;
  v_docs := v_docs || jsonb_build_array(jsonb_build_object('key', p_check, 'state', p_state, 'at', now()));
  update mymeal.cook_profiles set documents = v_docs where user_id = p_cook;
  perform mymeal.audit_auth('cook_check', p_cook, jsonb_build_object('check', p_check, 'state', p_state));

  select coalesce(array_agg(d ->> 'key'), '{}') into v_done from jsonb_array_elements(v_docs) d where d ->> 'state' = 'done';
  if v_status = 'submitted' and v_done @> array['photo_id', 'address_proof', 'food_certificate'] then
    perform mymeal.review_cook(p_cook, 'documents_checked');
    v_status := 'documents_checked';
  end if;
  if v_status = 'documents_checked' and v_done @> array['police'] then
    perform mymeal.review_cook(p_cook, 'background_check', null, true);
  end if;
end;
$$;

-- "Assign a cook": one assignment for each meal, each with its own visit time, all or nothing (AC-ADM-11, 13, 14)
-- p_items: [{"meal": "lunch", "visitStart": "11:00", "visitEnd": "12:00"}, ...]
create function mymeal.assign_home(p_household uuid, p_items jsonb, p_from date, p_until date, p_cook uuid, p_reason text default null) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare item jsonb; v_meal text; v_id uuid; v_count integer := 0;
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_from < mymeal.india_today() then
    raise exception 'choose today or a later date' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'choose the meals, dates and visit time first' using errcode = 'check_violation';
  end if;
  perform 1 from mymeal.households where id = p_household for update;
  if not found then raise exception 'no such home' using errcode = 'no_data_found'; end if;

  for item in select * from jsonb_array_elements(p_items) loop
    v_meal := item ->> 'meal';
    -- a meal already waiting in the queue (after a decline or a stop) is the one being assigned now
    update mymeal.assignments set meals = array_remove(meals, v_meal)
      where household_id = p_household and status = 'needs_assignment' and v_meal = any (meals) and cardinality(meals) > 1;
    update mymeal.assignments set status = 'cancelled'
      where household_id = p_household and status = 'needs_assignment' and meals = array[v_meal];
    insert into mymeal.assignments (household_id, status, start_date, end_date, meals, visit_start, visit_end)
    values (p_household, 'needs_assignment', p_from, p_until, array[v_meal], (item ->> 'visitStart')::time, (item ->> 'visitEnd')::time)
    returning id into v_id;
    perform mymeal.assign_cook(v_id, p_cook, p_reason);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- a different cook from a date on: the old assignment ends the day before and keeps its history (AC-ADM-15)
create function mymeal.replace_cook(p_assignment uuid, p_cook uuid, p_from date, p_reason text default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_id uuid;
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found or a.cook_id is null or a.status not in ('requested', 'accepted', 'active') then
    raise exception 'this home has no cook to replace' using errcode = 'check_violation';
  end if;
  if a.cook_id = p_cook then raise exception 'choose a different cook' using errcode = 'invalid_parameter_value'; end if;
  if p_from is null or p_from < mymeal.india_today() then
    raise exception 'choose today or a later date' using errcode = 'invalid_parameter_value';
  end if;
  if a.start_date < p_from then
    update mymeal.assignments set end_date = least(coalesce(end_date, p_from - 1), p_from - 1) where id = a.id;
  else
    update mymeal.assignments set status = 'cancelled' where id = a.id;
  end if;
  insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
  values (a.household_id, a.plan_id, 'needs_assignment', a.visit_times, p_from, case when a.end_date >= p_from then a.end_date end, a.meals, a.visit_start, a.visit_end)
  returning id into v_id;
  perform mymeal.assign_cook(v_id, p_cook, p_reason);
  perform mymeal.audit_auth('replace_cook', p_cook, jsonb_build_object('assignment', a.id, 'from', p_from));
end;
$$;

-- "Stop after today" for one home on the cook's page (AC-ADM-21)
create function mymeal.stop_assignment_after_today(p_assignment uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_today date := mymeal.india_today();
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found or a.status not in ('requested', 'accepted', 'active') or coalesce(a.end_date, 'infinity') <= v_today then
    raise exception 'this home has no cook to replace' using errcode = 'check_violation';
  end if;
  if a.start_date > v_today then
    update mymeal.assignments set cook_id = null, status = 'needs_assignment' where id = a.id;
  else
    update mymeal.assignments set end_date = v_today where id = a.id;
    insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
    values (a.household_id, a.plan_id, 'needs_assignment', a.visit_times, v_today + 1, a.end_date, a.meals, a.visit_start, a.visit_end);
  end if;
  perform mymeal.audit_auth('assignment_stop_after_today', a.cook_id, jsonb_build_object('assignment', a.id));
end;
$$;

revoke execute on function
  mymeal.admin_homes(), mymeal.admin_logs(date, date), mymeal.cook_pin_info(uuid), mymeal.reset_cook_pin(uuid, text),
  mymeal.set_cook_check(uuid, text, text), mymeal.assign_home(uuid, jsonb, date, date, uuid, text),
  mymeal.replace_cook(uuid, uuid, date, text), mymeal.stop_assignment_after_today(uuid)
  from public, anon;
grant execute on function
  mymeal.admin_homes(), mymeal.admin_logs(date, date), mymeal.cook_pin_info(uuid), mymeal.reset_cook_pin(uuid, text),
  mymeal.set_cook_check(uuid, text, text), mymeal.assign_home(uuid, jsonb, date, date, uuid, text),
  mymeal.replace_cook(uuid, uuid, date, text), mymeal.stop_assignment_after_today(uuid)
  to authenticated, service_role;

-- Spec 015: the design gaps that need new stored data (AC-GAP-01 to 07).
-- Never edit this file after it is applied; add a new migration instead.

-- ---------- people ----------
alter table mymeal.health_profiles drop constraint health_profiles_sex_check;
alter table mymeal.health_profiles
  add constraint health_profiles_sex_check check (sex in ('female', 'male', 'other', 'undisclosed')),
  add column work_type text check (work_type in ('desk', 'on_feet', 'shift', 'home', 'not_working')),
  add column exercise_time text check (exercise_time in ('none', 'morning', 'afternoon', 'evening')),
  add column cuisines text[] not null default '{}',
  add column dislikes text[] not null default '{}',
  add column spice text check (spice in ('mild', 'medium', 'hot')),
  add column meals_at_home text[] not null default '{}' check (meals_at_home <@ array['breakfast', 'lunch', 'snack', 'dinner']);

-- ---------- saving the household document: the same function as 0017, with the new person fields ----------
create or replace function mymeal.save_household_answers(p_household uuid, p_expected_version integer, p_answers jsonb, p_changes jsonb, p_consent jsonb)
returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_version integer;
  m jsonb;
  c jsonb;
  f jsonb;
  a jsonb;
  v_id uuid;
  v_holder uuid;
  v_ids uuid[] := '{}';
  v_before text;
  v_after text;
  h jsonb := coalesce(p_answers -> 'household', '{}'::jsonb);
  v_health_sql constant text := 'select row(sex, birth_date, age_years, height_cm, weight_kg, target_weight_kg, goal, pace, activity, diet, conditions, unmapped_conditions, medicines, pregnant, breastfeeding)::text from mymeal.health_profiles where id = $1';
begin
  if not mymeal.is_service() and not exists (select 1 from mymeal.households where id = p_household and owner_id = v_uid) then
    raise exception 'not your household' using errcode = 'insufficient_privilege';
  end if;
  select answers_version into v_version from mymeal.households where id = p_household for update;
  if not found then raise exception 'household not found' using errcode = 'no_data_found'; end if;
  if p_expected_version is distinct from v_version then
    raise exception 'these answers were changed somewhere else; please reload and try again' using errcode = 'serialization_failure';
  end if;
  if jsonb_typeof(p_answers -> 'members') is distinct from 'array' then
    raise exception 'members are required' using errcode = 'invalid_parameter_value';
  end if;

  for m in select x from jsonb_array_elements(p_answers -> 'members') x loop
    v_id := (m ->> 'id')::uuid;
    v_ids := v_ids || v_id;
    if exists (select 1 from mymeal.health_profiles where id = v_id and household_id <> p_household) then
      raise exception 'person belongs to another household' using errcode = 'insufficient_privilege';
    end if;
    insert into mymeal.health_profiles (id, household_id, name, relation, is_account_holder)
    values (v_id, p_household, m ->> 'name', m ->> 'relation', coalesce((m ->> 'isAccountHolder')::boolean, false))
    on conflict (id) do nothing;
    -- this person's consent goes in before their health details, so the check below sees it
    for c in select x from jsonb_array_elements(coalesce(p_consent, '[]'::jsonb)) x where x ->> 'profile_id' = m ->> 'id' loop
      insert into mymeal.consent_records (household_id, profile_id, action, version, recorded_by)
      values (p_household, v_id, c ->> 'action', c ->> 'version', v_uid);
    end loop;

    execute v_health_sql into v_before using v_id;
    update mymeal.health_profiles set
      name = m ->> 'name',
      relation = m ->> 'relation',
      sex = m ->> 'sex',
      birth_date = (m ->> 'birthDate')::date,
      age_years = (m ->> 'ageYears')::smallint,
      height_cm = (m ->> 'heightCm')::numeric,
      weight_kg = (m ->> 'weightKg')::numeric,
      target_weight_kg = (m ->> 'targetWeightKg')::numeric,
      goal = m ->> 'goal',
      pace = m ->> 'pace',
      activity = m ->> 'activity',
      diet = m ->> 'diet',
      allergies_declared = coalesce((m ->> 'allergiesDeclared')::boolean, false),
      conditions_declared = coalesce((m ->> 'conditionsDeclared')::boolean, false),
      conditions = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'conditions', '[]'::jsonb))), '{}'),
      unmapped_conditions = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'typedConditions', '[]'::jsonb))), '{}'),
      medicines = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'medicines', '[]'::jsonb))), '{}'),
      pregnant = coalesce((m ->> 'pregnant')::boolean, false),
      breastfeeding = coalesce((m ->> 'breastfeeding')::boolean, false),
      packed_lunch = coalesce((m ->> 'packedLunch')::boolean, false),
      work_type = m ->> 'workType',
      exercise_time = m ->> 'exerciseTime',
      cuisines = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'cuisines', '[]'::jsonb))), '{}'),
      dislikes = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'dislikes', '[]'::jsonb))), '{}'),
      spice = m ->> 'spice',
      meals_at_home = coalesce(array(select jsonb_array_elements_text(coalesce(m -> 'mealsAtHome', '[]'::jsonb))), '{}')
    where id = v_id;
    execute v_health_sql into v_after using v_id;
    if v_before is distinct from v_after and not mymeal.has_consent(v_id) then
      raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
    end if;
    if (m ->> 'isAccountHolder')::boolean then v_holder := v_id; end if;

    -- allergies: the picked ones are replaced; a typed one stays until it is removed, and an admin's mapping of it is never undone
    delete from mymeal.allergies where profile_id = v_id and not typed;
    delete from mymeal.allergies where profile_id = v_id and typed and not confirmed
      and allergen <> all (array(select jsonb_array_elements_text(coalesce(m -> 'typedAllergies', '[]'::jsonb))));
    for a in select x from jsonb_array_elements(coalesce(m -> 'allergies', '[]'::jsonb)) x loop
      if not exists (select 1 from mymeal.allergies where profile_id = v_id and allergen = a ->> 'allergen') then
        if not mymeal.has_consent(v_id) then
          raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
        end if;
        insert into mymeal.allergies (profile_id, allergen, severity, typed, confirmed)
        values (v_id, a ->> 'allergen', coalesce(a ->> 'severity', 'moderate'), false, true);
      end if;
    end loop;
    for a in select to_jsonb(x) from jsonb_array_elements_text(coalesce(m -> 'typedAllergies', '[]'::jsonb)) x loop
      if not exists (select 1 from mymeal.allergies where profile_id = v_id and typed and allergen = a #>> '{}') then
        if not mymeal.has_consent(v_id) then
          raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
        end if;
        insert into mymeal.allergies (profile_id, allergen, typed, confirmed) values (v_id, a #>> '{}', true, false);
      end if;
    end loop;

    delete from mymeal.fasting_days where profile_id = v_id;
    for f in select x from jsonb_array_elements(coalesce(m -> 'fasting', '[]'::jsonb)) x loop
      insert into mymeal.fasting_days (profile_id, kind, on_date, weekday, festival, fasting_type, rock_salt)
      values (v_id, f ->> 'kind', (f ->> 'onDate')::date, (f ->> 'weekday')::smallint, f ->> 'festival', f ->> 'type', coalesce((f ->> 'rockSalt')::boolean, true));
    end loop;
  end loop;

  -- a withdrawal for someone removed in this save: the record stays after the person is gone
  for c in select x from jsonb_array_elements(coalesce(p_consent, '[]'::jsonb)) x loop
    if not ((c ->> 'profile_id')::uuid = any (v_ids)) then
      if c ->> 'action' <> 'withdrawn' or not exists (select 1 from mymeal.health_profiles where id = (c ->> 'profile_id')::uuid and household_id = p_household) then
        raise exception 'consent for someone who is not in this household' using errcode = 'invalid_parameter_value';
      end if;
      insert into mymeal.consent_records (household_id, profile_id, action, version, recorded_by)
      values (p_household, (c ->> 'profile_id')::uuid, 'withdrawn', c ->> 'version', v_uid);
    end if;
  end loop;

  -- people who are no longer in the document
  delete from mymeal.health_profiles where household_id = p_household and not (id = any (v_ids)) and not is_account_holder;

  -- household-level answers sit on the account holder
  if v_holder is not null then
    insert into mymeal.food_preferences (profile_id, cuisines, dislikes, spice, oil, weekly_budget_inr, equipment, meal_times, visit_windows)
    values (
      v_holder,
      coalesce(array(select jsonb_array_elements_text(coalesce(h -> 'cuisines', '[]'::jsonb))), '{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(h -> 'dislikes', '[]'::jsonb))), '{}'),
      coalesce(h ->> 'spice', 'medium'),
      coalesce(h ->> 'oil', 'low'),
      (h ->> 'weeklyBudgetInr')::integer,
      case when h ? 'equipment' then array(select jsonb_array_elements_text(h -> 'equipment')) else array['gas_stove', 'pressure_cooker'] end,
      coalesce(h -> 'mealsWanted', '[]'::jsonb),
      coalesce(h -> 'visitWindows', '[]'::jsonb))
    on conflict (profile_id) do update set
      cuisines = excluded.cuisines, dislikes = excluded.dislikes, spice = excluded.spice, oil = excluded.oil,
      weekly_budget_inr = excluded.weekly_budget_inr, equipment = excluded.equipment,
      meal_times = excluded.meal_times, visit_windows = excluded.visit_windows;
  end if;

  for c in select x from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) x loop
    insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
    values (p_household, (c ->> 'profile_id')::uuid, c ->> 'field', c ->> 'effect', c ->> 'kind', v_uid);
  end loop;

  update mymeal.households set answers_version = answers_version + 1 where id = p_household returning answers_version into v_version;
  return v_version;
end;
$$;

-- ---------- cook stars (the meal_ratings policies already keep a cook from reading any rating) ----------
alter table mymeal.meal_ratings add column cook_stars smallint check (cook_stars between 1 and 5);
drop function mymeal.rate_meal(uuid, integer, text, text[], text);
create function mymeal.rate_meal(p_meal uuid, p_taste integer, p_quantity text, p_tags text[], p_comment text default null, p_cook_stars integer default null)
returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
  s timestamptz;
  c text := nullif(btrim(coalesce(p_comment, '')), '');
  k uuid;
  report boolean;
begin
  select * into m from mymeal.meals where id = p_meal;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if p_taste is null or p_taste not between 1 and 5 then raise exception 'choose 1 to 5 stars' using errcode = 'invalid_parameter_value'; end if;
  if p_quantity is null or p_quantity not in ('too_little', 'just_right', 'too_much') then raise exception 'say whether the quantity was right' using errcode = 'invalid_parameter_value'; end if;
  if not (coalesce(p_tags, '{}') <@ array['on_time', 'clean_kitchen', 'followed_recipe']) then raise exception 'choose from the tags shown' using errcode = 'invalid_parameter_value'; end if;
  if c is not null and char_length(c) > 500 then raise exception 'keep your comment under 500 characters' using errcode = 'invalid_parameter_value'; end if;
  if p_cook_stars is not null and p_cook_stars not between 1 and 5 then raise exception 'choose 1 to 5 stars for your cook' using errcode = 'invalid_parameter_value'; end if;
  s := mymeal.served_at(p_meal);
  if s is null then raise exception 'your cook has not served this meal yet' using errcode = 'check_violation'; end if;
  if now() - s > interval '48 hours' then raise exception 'this can no longer be changed here' using errcode = 'check_violation'; end if;

  -- the cook who served it; if that is not recorded, the cook assigned now
  select e.actor_id into k from mymeal.meal_status_events e where e.meal_id = p_meal and e.status = 'served' order by e.created_at desc limit 1;
  if k is null then
    select a.cook_id into k from mymeal.assignments a
      where a.household_id = v.household_id and a.status in ('accepted', 'active') order by a.created_at desc, a.id limit 1;
  end if;
  insert into mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment, cook_stars)
    values (p_meal, v.household_id, k, p_taste, p_quantity, coalesce(p_tags, '{}'), c, p_cook_stars)
    on conflict (meal_id) do update set taste = excluded.taste, quantity = excluded.quantity, tags = excluded.tags,
      comment = excluded.comment, cook_stars = excluded.cook_stars, updated_at = now();

  report := c is not null and c ~* '\m(peanuts?|nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|sesame|reaction|rash|itch(y|ing)?|vomit(ed|ing)?|threw up|sick|nausea|nauseous|diarrh?oea|ill|allerg(y|ic|ies)|swelling|swollen|hives|breathing|anaphyla\w*)\M';
  if report and not exists (
    select 1 from mymeal.complaints x
    where x.household_id = v.household_id and x.type = 'allergy_safety' and x.status = 'open' and x.detail = c
  ) then
    insert into mymeal.complaints (household_id, cook_id, type, priority, detail, in_safety_log, opened_by)
      values (v.household_id, k, 'allergy_safety', 'safety', c, true, auth.uid());
  end if;
  return report;
end;
$$;
revoke all on function mymeal.rate_meal(uuid, integer, text, text[], text, integer) from public, anon;
grant execute on function mymeal.rate_meal(uuid, integer, text, text[], text, integer) to authenticated;

-- ---------- remove one fasting day (AC-GAP-05) ----------
-- The dishes are not replanned. Removing a fast only loosens what a person may eat, so the allergy check on each meal still holds.
create function mymeal.remove_fast_day(p_plan uuid, p_member uuid, p_day integer) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v mymeal.meal_plans;
  d date;
begin
  v := mymeal.plan_for_owner(p_plan);
  d := v.start_date + p_day;
  if not exists (select 1 from jsonb_array_elements(v.fasting) x where x ->> 'memberId' = p_member::text and (x ->> 'day')::integer = p_day) then
    raise exception 'that is not a fasting day in this plan' using errcode = 'no_data_found';
  end if;
  if not mymeal.before_cutoff(d) then raise exception 'after the cut-off for this day' using errcode = 'check_violation'; end if;
  update mymeal.meal_plans
    set fasting = coalesce((select jsonb_agg(x) from jsonb_array_elements(v.fasting) x
                            where not (x ->> 'memberId' = p_member::text and (x ->> 'day')::integer = p_day)), '[]'::jsonb)
    where id = p_plan;
  delete from mymeal.fasting_days f using mymeal.health_profiles h
    where f.profile_id = p_member and h.id = f.profile_id and h.household_id = v.household_id
      and ((f.kind = 'date' and f.on_date = d) or (f.kind = 'weekday' and f.weekday = extract(isodow from d)::integer - 1));
  -- an open form holds the old fasting days; make it reload rather than put them back
  update mymeal.households set answers_version = answers_version + 1 where id = v.household_id;
  perform mymeal.notify_cook(v.household_id, 'A fasting day on ' || d || ' was removed');
end;
$$;
revoke all on function mymeal.remove_fast_day(uuid, uuid, integer) from public, anon;
grant execute on function mymeal.remove_fast_day(uuid, uuid, integer) to authenticated;

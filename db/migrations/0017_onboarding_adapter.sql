-- Spec 004 / 006 part 2b: the onboarding adapter (AC-ONB-35, 36).
-- Never edit this file after it is applied; add a new migration instead.
--
-- The screens keep a person's answers as one document. These two functions are how that document reaches the tables, in one transaction:
--   start_household()         creates the signed-in customer's household and its account-holder person (once).
--   save_household_answers()  saves the whole document, the consent records and the change records together, and refuses a save made
--                             from an older copy (two tabs cannot overwrite each other).
-- Household-level answers (meals wanted, visit windows, cuisines, dislikes, spice, oil, budget, equipment) live on the account holder's
-- food_preferences row; that table already has a column for each.

alter table mymeal.households
  add column answers_version integer not null default 0;

alter table mymeal.health_profiles
  add column age_years smallint check (age_years between 0 and 120),
  add column pace text check (pace in ('gentle', 'steady', 'faster')),
  add column allergies_declared boolean not null default false,
  add column conditions_declared boolean not null default false,
  add column packed_lunch boolean not null default false;

-- ---------- start_household ----------
create function mymeal.start_household(p_name text default 'My home') returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_household uuid;
  v_holder uuid;
begin
  if v_uid is null or not exists (select 1 from mymeal.users where id = v_uid and role = 'customer' and active) then
    raise exception 'only a customer can start a household' using errcode = 'insufficient_privilege';
  end if;
  select id into v_household from mymeal.households where owner_id = v_uid order by created_at limit 1;
  if v_household is null then
    insert into mymeal.households (owner_id, name) values (v_uid, coalesce(nullif(btrim(p_name), ''), 'My home')) returning id into v_household;
  end if;
  select id into v_holder from mymeal.health_profiles where household_id = v_household and is_account_holder limit 1;
  if v_holder is null then
    insert into mymeal.health_profiles (household_id, name, relation, is_account_holder)
    values (v_household, coalesce(nullif(btrim((select full_name from mymeal.users where id = v_uid)), ''), 'Me'), 'self', true)
    returning id into v_holder;
  end if;
  return jsonb_build_object('household_id', v_household, 'holder_id', v_holder);
end;
$$;

-- ---------- save_household_answers ----------
-- p_answers: { household: {mealsWanted, visitWindows, cuisines, dislikes, spice, oil, weeklyBudgetInr, equipment},
--              members: [ {id, name, isAccountHolder, relation, sex, birthDate, ageYears, heightCm, weightKg, targetWeightKg, goal, pace,
--                          activity, diet, allergiesDeclared, allergies:[{allergen,severity}], typedAllergies, conditionsDeclared, conditions,
--                          typedConditions, medicines, pregnant, breastfeeding, packedLunch, fasting:[{kind,onDate,weekday,festival,type,rockSalt}]} ] }
-- p_changes: [ {profile_id, field, effect, kind} ]    p_consent: [ {profile_id, action, version} ]
-- A person in the database who is not in p_answers is removed (their consent and change records stay: they have no foreign key).
-- Health details are refused for anyone without consent on record, but only when they would actually change.
create function mymeal.save_household_answers(p_household uuid, p_expected_version integer, p_answers jsonb, p_changes jsonb, p_consent jsonb)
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
      packed_lunch = coalesce((m ->> 'packedLunch')::boolean, false)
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

revoke execute on function mymeal.start_household(text), mymeal.save_household_answers(uuid, integer, jsonb, jsonb, jsonb) from public, anon;
grant execute on function mymeal.start_household(text), mymeal.save_household_answers(uuid, integer, jsonb, jsonb, jsonb) to authenticated, service_role;

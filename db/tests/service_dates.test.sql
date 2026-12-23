-- Service dates and a fast that ends in the evening. Needs migrations 0001..0090. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; denied boolean; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); lunch uuid := gen_random_uuid(); dinner uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.save(p_uid uuid, p_house uuid, p_me uuid, p_extra jsonb) RETURNS void LANGUAGE plpgsql AS $f$
  DECLARE doc jsonb; ver integer; consent jsonb := '[]';
  BEGIN
    SELECT answers_version INTO ver FROM mymeal.households WHERE id = p_house;
    IF ver = 0 THEN consent := jsonb_build_array(jsonb_build_object('profile_id', p_me, 'action', 'given', 'version', 'v0')); END IF;
    doc := jsonb_build_object('members', jsonb_build_array(
      jsonb_build_object('id', p_me, 'name', 'Asha', 'relation', 'self', 'isAccountHolder', true, 'diet', 'vegetarian', 'ageYears', 34) || p_extra));
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM mymeal.save_household_answers(p_house, ver, doc, '[]', consent);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, cook, diet, ops]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust'), (cook, 'cook', 'Cook'), (diet, 'dietitian', 'Diet'), (ops, 'customer', 'Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home');
  PERFORM pg_temp.save(cust, house, me, '{}');

  -- the fast's "ends at night" answer is saved
  PERFORM pg_temp.save(cust, house, me, jsonb_build_object('fasting', jsonb_build_array(
    jsonb_build_object('kind', 'date', 'onDate', today + 3, 'type', 'upvas_food', 'atNight', true))));
  IF NOT (SELECT ends_at_night FROM mymeal.fasting_days WHERE profile_id = me) THEN RAISE EXCEPTION 'FAIL atNight was not saved'; END IF; n := n + 1;

  -- the customer names their dates
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.set_service_dates(today, today + 20);
  denied := false;
  BEGIN PERFORM mymeal.set_service_dates(today - 1); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL a past start was taken'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.set_service_dates(today + 2, today + 1); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL a last date before the start was taken'; END IF; n := n + 1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  IF (SELECT (service_from, service_until) FROM mymeal.households WHERE id = house) IS DISTINCT FROM (today, today + 20) THEN RAISE EXCEPTION 'FAIL the dates were not kept'; END IF; n := n + 1;

  -- rice breaks the fast at lunch and is allowed at dinner
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rec, 'Rice', 'e1', 'p1');
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rec, 'rice_white', 70);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan, house, today, today + 6, 'validated', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (lunch, plan, rec, today + 3, 'lunch', 1, 'e1', 'p1', clock_timestamp()), (dinner, plan, rec, today + 3, 'dinner', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (lunch, me, 1), (dinner, me, 1);
  IF NOT mymeal.meal_breaks_a_fast(lunch) THEN RAISE EXCEPTION 'FAIL lunch should break the fast'; END IF; n := n + 1;
  IF mymeal.meal_breaks_a_fast(dinner) THEN RAISE EXCEPTION 'FAIL dinner should not be held to the fast'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END;
$t$;

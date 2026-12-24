-- AC-SF-03 and AC-ADM-11 (migration 0096). Needs migrations 0001..0096. Rolls back: ends by raising PASSED.
-- Everything is saved the way onboarding saves it: no member_meals row is written by hand.
DO $t$
DECLARE
  n int := 0; v jsonb;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); meal uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.save(p_uid uuid, p_house uuid, p_me uuid, p_home jsonb) RETURNS void LANGUAGE plpgsql AS $f$
  DECLARE doc jsonb; ver integer; consent jsonb := '[]';
  BEGIN
    SELECT answers_version INTO ver FROM mymeal.households WHERE id = p_house;
    IF ver = 0 THEN consent := jsonb_build_array(jsonb_build_object('profile_id', p_me, 'action', 'given', 'version', 'v0')); END IF;
    doc := jsonb_build_object('household', p_home, 'members', jsonb_build_array(
      jsonb_build_object('id', p_me, 'name', 'Asha', 'relation', 'self', 'isAccountHolder', true, 'diet', 'vegetarian', 'ageYears', 34)));
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM mymeal.save_household_answers(p_house, ver, doc, '[]', consent);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, cook, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust, 'customer', NULL, 'Cust'), (cook, 'cook', NULL, 'Cook'), (ops, 'admin', 'operations', 'Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home');
  PERFORM pg_temp.save(cust, house, me, '{"mealsWanted": ["lunch", "dinner"], "dislikes": ["okra"]}');

  -- the home reaches the admin with the meals the customer asked for
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  v := mymeal.admin_homes();
  PERFORM set_config('request.jwt.claims', '', true);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) x WHERE x ->> 'id' = house::text AND x -> 'meals' @> '["lunch", "dinner"]' AND jsonb_array_length(x -> 'meals') = 2) THEN
    RAISE 'FAIL AC-ADM-11 the home has no meals to assign: %', v; END IF; n := n + 1;

  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (house, cook, 'accepted');
  UPDATE mymeal.assignments SET start_date = today, meals = ARRAY['lunch'] WHERE household_id = house;
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rec, 'Dal', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan, house, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal, plan, rec, today + 3, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal, me, 1);

  -- a plain dislike holds nothing
  PERFORM pg_temp.save(cust, house, me, '{"mealsWanted": ["lunch", "dinner"], "dislikes": ["okra", "brinjal"]}');
  IF NOT EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE 'FAIL a plain dislike held the meal'; END IF; n := n + 1;

  -- an allergy written there holds the confirmed meal
  PERFORM pg_temp.save(cust, house, me, '{"mealsWanted": ["lunch", "dinner"], "dislikes": ["peanut allergy"]}');
  IF EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE 'FAIL AC-SF-03 the cook still sees the meal'; END IF; n := n + 1;

  -- the same line saved again does not hold a meal that has since been checked
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = meal;
  PERFORM pg_temp.save(cust, house, me, '{"mealsWanted": ["lunch", "dinner"], "dislikes": ["peanut allergy"]}');
  IF NOT EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE 'FAIL the same line held it again'; END IF; n := n + 1;

  -- written straight to the table, as a signed-in customer can
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE mymeal.food_preferences SET dislikes = ARRAY['peanut allergy', 'sesame allergy'] WHERE profile_id = me;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  IF EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE 'FAIL AC-SF-03 a direct write did not hold the meal'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

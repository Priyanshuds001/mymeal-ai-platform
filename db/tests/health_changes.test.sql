-- Spec 027 (AC-SF2-03 to 06). Needs migrations 0001..0082. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; v mymeal.meal_plans;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); meal uuid := gen_random_uuid(); stamp text; denied boolean; c int;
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
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (house, cook, 'accepted');
  UPDATE mymeal.assignments SET start_date = today, meals = ARRAY['lunch'] WHERE household_id = house;
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rec, 'Dal', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan, house, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal, plan, rec, today + 3, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal, me, 1);

  -- the meal is rice, which is not an upvas food
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rec, 'rice_white', 70);
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin' WHERE id = ops;

  -- AC-SF2-04 a fast added later on the meal's day takes that meal back from the cook
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type) VALUES (me, 'date', today + 3, 'upvas_food');
  IF (SELECT checked_at FROM mymeal.meals WHERE id = meal) IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SF2-04 the meal is still checked'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE EXCEPTION 'FAIL AC-SF2-04 the cook still sees it'; END IF; n := n + 1;
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF NOT v.fasting @> jsonb_build_array(jsonb_build_object('memberId', me, 'day', 3, 'type', 'upvas_food')) THEN RAISE EXCEPTION 'FAIL AC-SF2-04 swaps would not know about the fast: %', v.fasting; END IF; n := n + 1;

  -- cancelling it gives the meal back
  UPDATE mymeal.fasting_days SET status = 'cancelled' WHERE profile_id = me;
  IF NOT EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE EXCEPTION 'FAIL AC-SF2-04 cancelling did not give it back'; END IF; n := n + 1;
  IF (SELECT fasting FROM mymeal.meal_plans WHERE id = plan) <> '[]'::jsonb THEN RAISE EXCEPTION 'FAIL AC-SF2-04 the fast stayed on the plan'; END IF; n := n + 1;

  -- a fast the dish already keeps changes nothing
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type) VALUES (me, 'date', today + 4, 'upvas_food');
  IF (SELECT checked_at FROM mymeal.meals WHERE id = meal) IS NULL THEN RAISE EXCEPTION 'FAIL AC-SF2-04 another day held the meal'; END IF; n := n + 1;

  -- AC-SF2-03 a plan made before a health change is not saved as checked
  SET LOCAL ROLE service_role;
  stamp := mymeal.household_health_stamp(house);
  RESET ROLE;
  UPDATE mymeal.health_profiles SET weight_kg = 70 WHERE id = me;
  denied := false;
  SET LOCAL ROLE service_role;
  BEGIN
    PERFORM mymeal.save_generated_plan(jsonb_build_object('household_id', house, 'start_date', today + 7, 'end_date', today + 13,
      'engine_version', 'e1', 'prompt_version', 'p1', 'health_stamp', stamp, 'meals', jsonb_build_array(jsonb_build_object(
        'slot_date', today + 8, 'slot', 'lunch', 'engine_version', 'e1', 'prompt_version', 'p1',
        'recipe', jsonb_build_object('name', 'Dal', 'engine_version', 'e1', 'prompt_version', 'p1'),
        'eaters', jsonb_build_array(jsonb_build_object('profile_id', me, 'portion', 1))))));
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-SF2-03 an out-of-date plan was saved'; END IF; n := n + 1;
  PERFORM mymeal.save_generated_plan(jsonb_build_object('household_id', house, 'start_date', today + 7, 'end_date', today + 13,
    'engine_version', 'e1', 'prompt_version', 'p1', 'health_stamp', mymeal.household_health_stamp(house), 'meals', jsonb_build_array(jsonb_build_object(
      'slot_date', today + 8, 'slot', 'lunch', 'engine_version', 'e1', 'prompt_version', 'p1',
      'recipe', jsonb_build_object('name', 'Dal', 'engine_version', 'e1', 'prompt_version', 'p1'),
      'eaters', jsonb_build_array(jsonb_build_object('profile_id', me, 'portion', 1))))));
  RESET ROLE;
  n := n + 1;

  -- AC-SF2-06 a staff edit to health answers is on record, without the answers themselves
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.admin_save_member(me, 'asked on the phone', '{"name":"Asha"}', '{thyroid}', '{}', '{}', '{}', '{}', '{}', NULL);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = ops AND action = 'edit_member_health' AND subject_profile_id = me AND reason = 'asked on the phone';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SF2-06 audit entries: %', c; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

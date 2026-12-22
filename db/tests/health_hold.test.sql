-- Spec 026 (AC-SF-06). Needs migrations 0001..0079. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; v mymeal.meal_plans;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); meal uuid := gen_random_uuid(); plan2 uuid := gen_random_uuid(); meal2 uuid := gen_random_uuid();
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

  -- a condition added after the week was confirmed
  PERFORM pg_temp.save(cust, house, me, '{"conditions": ["diabetes"]}');
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' OR NOT v.medical_flag OR v.held_from IS DISTINCT FROM 'confirmed' OR NOT 'medical condition' = ANY (v.reasons) THEN
    RAISE EXCEPTION 'FAIL AC-SF-06 condition not held: % % %', v.status, v.medical_flag, v.reasons; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE EXCEPTION 'FAIL AC-SF-06 the cook still sees the meal'; END IF; n := n + 1;

  -- the dietitian can approve it, and the cook gets the week back
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan, diet, 'approved', v.last_change_at);
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL AC-SF-06 approval did not release'; END IF; n := n + 1;

  -- saving the same answers again holds nothing
  PERFORM pg_temp.save(cust, house, me, '{"conditions": ["diabetes"]}');
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL AC-SF-06 the same condition held it again'; END IF; n := n + 1;

  -- a second condition, then pregnancy
  PERFORM pg_temp.save(cust, house, me, '{"conditions": ["diabetes", "kidney"]}');
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-SF-06 second condition'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan, diet, 'approved', v.last_change_at);
  PERFORM pg_temp.save(cust, house, me, '{"conditions": ["diabetes", "kidney"], "pregnant": true}');
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' OR NOT 'pregnancy' = ANY (v.reasons) THEN RAISE EXCEPTION 'FAIL AC-SF-06 pregnancy: % %', v.status, v.reasons; END IF; n := n + 1;

  -- an allergy written as a condition changes what is safe to eat, so approval alone must not release the meals
  PERFORM pg_temp.save(cust, house, me, '{"conditions": ["diabetes", "kidney"], "pregnant": true, "typedConditions": ["peanut allergy"]}');
  IF NOT mymeal.meal_check_stale(meal) THEN RAISE EXCEPTION 'FAIL AC-SF-03 a written allergy did not mark the meal'; END IF; n := n + 1;

  -- the same through the admin's edit of a member: it can be approved too (checked on a home with no written allergy)
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin' WHERE id = ops;
  UPDATE mymeal.health_profiles SET unmapped_conditions = '{}', conditions = '{}', pregnant = false WHERE id = me;
  UPDATE mymeal.health_profiles SET conditions_declared = true, allergies_declared = true WHERE id = me;   -- as onboarding leaves them
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = meal;
  UPDATE mymeal.meal_plans SET status = 'confirmed', held_from = NULL, open_unsafe_flags = 0, reasons = '{}', medical_flag = false WHERE id = plan;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.admin_save_member(me, 'asked on the phone', '{"name":"Asha"}', '{thyroid}', '{}', '{}', '{}', '{}', '{}', NULL);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-SF-06 admin edit did not hold: %', v.status; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan, diet, 'approved', v.last_change_at);
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL AC-SF-06 admin edit could not be approved'; END IF; n := n + 1;

  -- a plan saved without the reason for someone who already has a condition
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan2, house, today + 7, today + 13, 'validated', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal2, plan2, rec, today + 8, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal2, me, 1);
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan2) <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-SF-06 new plan not held'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

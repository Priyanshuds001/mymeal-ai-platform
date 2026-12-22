-- Spec 019 part A (AC-MED-04, 06, 08, 09, 10). Needs migrations 0001..0056. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; v mymeal.meal_plans; t timestamptz; denied boolean;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); other uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); meal uuid := gen_random_uuid(); plan2 uuid := gen_random_uuid(); meal2 uuid := gen_random_uuid();
BEGIN
  -- the household save the web and the app use, as the customer: two people, one with an allergy
  CREATE FUNCTION pg_temp.save(p_uid uuid, p_house uuid, p_me uuid, p_other uuid, p_medicines text[], p_diet text DEFAULT 'vegetarian')
  RETURNS void LANGUAGE plpgsql AS $f$
  DECLARE doc jsonb; ver integer; consent jsonb := '[]';
  BEGIN
    SELECT answers_version INTO ver FROM mymeal.households WHERE id = p_house;
    IF ver = 0 THEN
      consent := jsonb_build_array(jsonb_build_object('profile_id', p_me, 'action', 'given', 'version', 'v0'),
                                   jsonb_build_object('profile_id', p_other, 'action', 'given', 'version', 'v0'));
    END IF;
    doc := jsonb_build_object('members', jsonb_build_array(
      jsonb_build_object('id', p_me, 'name', 'Asha', 'relation', 'self', 'isAccountHolder', true, 'diet', p_diet, 'medicines', to_jsonb(p_medicines),
        'allergies', jsonb_build_array(jsonb_build_object('allergen', 'peanut', 'severity', 'severe'))),
      jsonb_build_object('id', p_other, 'name', 'Ravi', 'relation', 'spouse', 'diet', 'vegetarian')));
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM mymeal.save_household_answers(p_house, ver, doc, '[]', consent);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, cook, diet]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust'), (cook, 'cook', 'Cook'), (diet, 'dietitian', 'Diet')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home');
  PERFORM pg_temp.save(cust, house, me, other, '{}');
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (house, cook, 'accepted');
  UPDATE mymeal.assignments SET start_date = today, meals = ARRAY['lunch'] WHERE household_id = house;
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rec, 'Dal', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan, house, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal, plan, rec, today + 3, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal, me, 1), (meal, other, 1);

  IF mymeal.listed_medicines(ARRAY['None', ' Nil. ', 'N/A', '-', 'Some Tablet', 'some tablet']) <> ARRAY['sometablet'] THEN
    RAISE EXCEPTION 'FAIL AC-MED-04 none words'; END IF; n := n + 1;

  PERFORM pg_temp.save(cust, house, me, other, ARRAY['None']);
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'confirmed' OR v.medical_flag THEN RAISE EXCEPTION 'FAIL AC-MED-04 "none" held the plan'; END IF; n := n + 1;
  -- re-typing the box is still an edit, which flags a confirmed week (0035); clear it so the release is tested on a clean one
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = plan;

  SELECT health_changed_at INTO t FROM mymeal.health_profiles WHERE id = me;
  PERFORM pg_temp.save(cust, house, me, other, ARRAY['Some tablet']);
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' OR NOT v.medical_flag OR v.held_from IS DISTINCT FROM 'confirmed' OR NOT 'medicine or supplement' = ANY (v.reasons) THEN
    RAISE EXCEPTION 'FAIL AC-MED-08 not held: % % %', v.status, v.medical_flag, v.held_from; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE EXCEPTION 'FAIL AC-MED-08 the cook still sees the meal'; END IF; n := n + 1;
  IF (SELECT health_changed_at FROM mymeal.health_profiles WHERE id = me) <> t THEN RAISE EXCEPTION 'FAIL the meals went stale'; END IF; n := n + 1;
  IF mymeal.meal_check_stale(meal) THEN RAISE EXCEPTION 'FAIL the save marked the other person or the allergy as changed'; END IF; n := n + 1;

  denied := false;
  BEGIN UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = plan; EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL SAF-05 confirmed without a dietitian'; END IF; n := n + 1;

  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan, diet, 'approved', v.last_change_at);
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'confirmed' OR v.held_from IS NOT NULL THEN RAISE EXCEPTION 'FAIL approval did not release: %', v.status; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.cook_meals(cook, today + 3)) THEN RAISE EXCEPTION 'FAIL the cook did not get the meal back'; END IF; n := n + 1;

  PERFORM pg_temp.save(cust, house, me, other, ARRAY['SOME TABLET.']);
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL the same medicine held it again'; END IF; n := n + 1;
  -- cleared again, so the stale check below is what stops the release
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = plan;

  -- another medicine together with another health change: the approval alone must not release the week
  PERFORM pg_temp.save(cust, house, me, other, ARRAY['Some tablet', 'Another'], 'vegan');
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan;
  IF v.status <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-MED-08 second medicine'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan, diet, 'approved', v.last_change_at);
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan) <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL stale meals were released'; END IF; n := n + 1;

  -- a plan saved without the flag for someone already taking one
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (plan2, house, today + 7, today + 13, 'validated', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal2, plan2, rec, today + 8, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal2, me, 1);
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan2;
  IF v.status <> 'pending_dietitian_review' OR NOT v.medical_flag OR v.held_from IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL AC-MED-06 new plan not held: %', v.status; END IF; n := n + 1;

  -- AC-MED-10: what the migration does to plans that were already there
  UPDATE mymeal.meal_plans SET status = 'validated', medical_flag = false, reasons = '{}' WHERE id = plan2;
  PERFORM mymeal.hold_medicine_plans();
  SELECT * INTO v FROM mymeal.meal_plans WHERE id = plan2;
  IF v.status <> 'pending_dietitian_review' OR NOT v.medical_flag THEN RAISE EXCEPTION 'FAIL AC-MED-10 %', v.status; END IF; n := n + 1;

  -- validated, approved, then confirmed by the customer
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) VALUES (plan2, diet, 'approved', v.last_change_at);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.confirm_plan(plan2);
  denied := false;
  BEGIN PERFORM mymeal.hold_medicine_plans(); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  IF NOT denied THEN RAISE EXCEPTION 'FAIL a customer may call the hold'; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.meal_plans WHERE id = plan2) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL not confirmed after approval'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

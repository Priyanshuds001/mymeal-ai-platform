-- AC-PLN-15, undoing a skip (migration 0098). Needs migrations 0001..0098. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; at timestamptz;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); other uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); ing text;
  pa uuid := gen_random_uuid(); pf uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); late uuid := gen_random_uuid(); f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid();
BEGIN
  -- runs one call as a signed-in person: 'ok', or the refusal's own words
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN res := SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.skip(p_uid uuid, p_meal uuid) RETURNS text LANGUAGE sql AS $f$ SELECT pg_temp.run(p_uid, format('select mymeal.skip_meal(%L)', p_meal)) $f$;
  CREATE FUNCTION pg_temp.undo(p_uid uuid, p_meal uuid) RETURNS text LANGUAGE sql AS $f$ SELECT pg_temp.run(p_uid, format('select mymeal.unskip_meal(%L)', p_meal)) $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, other, cook, diet]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust'), (other, 'customer', 'Other'), (cook, 'cook', 'Cook'), (diet, 'dietitian', 'Diet')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (me, h, 'Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h, me, 'given', 'v0');
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h, cook, 'accepted');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e1', 'p1');
  SELECT id INTO ing FROM mymeal.ingredients WHERE NOT upvas_allowed ORDER BY id LIMIT 1;
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rc, ing, 100);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pa, h, today + 10, today + 16, 'confirmed', false, 'e1', 'p1'), (pf, h, today + 20, today + 26, 'pending_dietitian_review', true, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (m1, pa, rc, today + 10, 'lunch', 1, 'e1', 'p1', clock_timestamp()), (m2, pa, rc, today + 11, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (late, pa, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (f1, pf, rc, today + 20, 'lunch', 1, 'e1', 'p1', clock_timestamp()), (f2, pf, rc, today + 21, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT x, me, 1 FROM unnest(ARRAY[m1, m2, late, f1, f2]) x;

  -- ===== the plain case =====
  t := pg_temp.undo(cust, m1);
  IF t <> 'this meal was not skipped by you' THEN RAISE EXCEPTION 'FAIL undone without a skip: %', t; END IF; n := n + 1;
  t := pg_temp.skip(cust, m1);
  IF t <> 'ok' OR (SELECT skipped_at FROM mymeal.meals WHERE id = m1) IS NULL THEN RAISE EXCEPTION 'FAIL skip: %', t; END IF; n := n + 1;
  t := pg_temp.undo(other, m1);
  IF t <> 'not your plan' THEN RAISE EXCEPTION 'FAIL another household undid it: %', t; END IF; n := n + 1;
  t := pg_temp.undo(cust, m1);
  IF t <> 'ok' OR NOT EXISTS (SELECT 1 FROM mymeal.meals WHERE id = m1 AND status = 'scheduled' AND skip_reason IS NULL AND skipped_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL AC-PLN-15 undo: %', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cook;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL the cook was told % times, not twice', c; END IF; n := n + 1;

  -- ===== refusals =====
  UPDATE mymeal.meals SET status = 'skipped', skip_reason = 'skipped' WHERE id = late;
  t := pg_temp.undo(cust, late);
  IF t <> 'after the cut-off for this meal' THEN RAISE EXCEPTION 'FAIL AC-PLN-14 undone after the cut-off: %', t; END IF; n := n + 1;
  UPDATE mymeal.meals SET status = 'skipped', skip_reason = 'paused' WHERE id = m2;
  t := pg_temp.undo(cust, m2);
  IF t <> 'this meal was not skipped by you' THEN RAISE EXCEPTION 'FAIL a paused meal came back: %', t; END IF; n := n + 1;
  UPDATE mymeal.meals SET status = 'scheduled', skip_reason = NULL WHERE id = m2;

  t := pg_temp.skip(cust, m1);
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL skip again: %', t; END IF; n := n + 1;
  INSERT INTO mymeal.service_pauses (household_id, start_date, end_date) VALUES (h, today + 10, today + 10);
  t := pg_temp.undo(cust, m1);
  IF t <> 'service is paused on that day' THEN RAISE EXCEPTION 'FAIL undone inside a pause: %', t; END IF; n := n + 1;
  UPDATE mymeal.service_pauses SET cancelled_at = now() WHERE household_id = h;

  -- a fast added while the meal was skipped (the check is made fresh, so only the fast can refuse it)
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type) VALUES (me, 'date', today + 10, 'upvas_food');
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = m1;
  t := pg_temp.undo(cust, m1);
  IF t <> 'this dish does not fit a fast on that day' THEN RAISE EXCEPTION 'FAIL undone on a fast: %', t; END IF; n := n + 1;
  DELETE FROM mymeal.fasting_days WHERE profile_id = me;

  -- an allergy added while it was skipped
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = m1;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'peanut', 'severe');
  t := pg_temp.undo(cust, m1);
  IF t <> 'this meal needs a new safety check' THEN RAISE EXCEPTION 'FAIL undone after an allergy was added: %', t; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.meals WHERE id = m1) <> 'skipped' THEN RAISE EXCEPTION 'FAIL a refusal changed the meal'; END IF; n := n + 1;
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE plan_id IN (pa, pf);

  -- ===== a plan a dietitian checks =====
  -- put back before the check: a reviewer who has the plan open must open it again
  t := pg_temp.skip(cust, f1);
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL skip in a flagged plan: %', t; END IF; n := n + 1;
  SELECT last_change_at INTO at FROM mymeal.meal_plans WHERE id = pf;
  t := pg_temp.undo(cust, f1);
  IF t <> 'ok' OR (SELECT last_change_at FROM mymeal.meal_plans WHERE id = pf) IS NOT DISTINCT FROM at THEN RAISE EXCEPTION 'FAIL the open review was not made out of date: %', t; END IF; n := n + 1;
  -- skipped, then approved without it: it cannot come back unseen
  PERFORM pg_temp.skip(cust, f1);
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at, created_at)
    SELECT pf, diet, 'approved', last_change_at, clock_timestamp() FROM mymeal.meal_plans WHERE id = pf;
  t := pg_temp.undo(cust, f1);
  IF t <> 'this meal needs a new safety check' THEN RAISE EXCEPTION 'FAIL an unreviewed meal came back: %', t; END IF; n := n + 1;
  -- approved with it in the plan, then skipped by mistake: it comes back and the approval still counts
  SELECT last_change_at INTO at FROM mymeal.meal_plans WHERE id = pf;
  PERFORM pg_temp.skip(cust, f2);
  t := pg_temp.undo(cust, f2);
  IF t <> 'ok' OR (SELECT last_change_at FROM mymeal.meal_plans WHERE id = pf) IS DISTINCT FROM at THEN RAISE EXCEPTION 'FAIL a reviewed meal did not come back cleanly: %', t; END IF; n := n + 1;

  IF has_function_privilege('anon', 'mymeal.unskip_meal(uuid)', 'execute') THEN RAISE EXCEPTION 'FAIL anon can undo'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

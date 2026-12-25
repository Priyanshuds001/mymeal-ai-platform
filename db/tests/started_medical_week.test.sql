-- MYAI-004. A medical week that has begun keeps its remaining meals: a change is refused, not sent back to review. Needs migrations 0001..0112. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; d date := mymeal.india_today(); a uuid; s uuid;
  ops uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid(); diet uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  m0 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, ck, ck2, cu, diet]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = ops;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id IN (ck, ck2);
  INSERT INTO mymeal.cook_profiles (user_id, verification_status, background_recorded) VALUES (ck, 'approved', true), (ck2, 'approved', true);
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'Home');
  INSERT INTO mymeal.household_addresses (household_id, address_line) VALUES (h, '12 Test Lane');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder, diet) VALUES (p, h, 'Asha', 'self', true, 'vegetarian'), (p2, h, 'Kid', 'child', false, 'vegetarian');
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu), (h, p2, 'given', '1', cu);
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e', 'p');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, confirmed_at) VALUES (pl, h, d - 3, d + 6, 'confirmed', 'e', 'p', now() - interval '4 days');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at)
    VALUES (m0, pl, rc, d, 'lunch', 'e', 'p', clock_timestamp()), (m1, pl, rc, d + 1, 'lunch', 'e', 'p', clock_timestamp()), (m3, pl, rc, d + 3, 'lunch', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m0, p, 1), (m1, p, 1), (m3, p2, 1);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (h, ck, 'accepted', ARRAY['lunch'], d - 3, '11:00', '12:00') RETURNING id INTO a;

  UPDATE mymeal.meal_plans SET status = 'pending_dietitian_review', medical_flag = true, confirmed_at = null WHERE id = pl;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at) SELECT pl, diet, 'approved', last_change_at FROM mymeal.meal_plans WHERE id = pl;
  UPDATE mymeal.meal_plans SET status = 'confirmed', confirmed_at = now() WHERE id = pl;
  IF (SELECT count(*) FROM mymeal.cook_meals(ck, d)) <> 1 THEN RAISE EXCEPTION 'FAIL setup: the cook has no meal today'; END IF; n := n + 1;
  t := pg_temp.run(cu, format('select mymeal.set_portion(%L, %L, 0.75)::text', m3, p2));
  IF t NOT LIKE 'ERR 23514%has started%' THEN RAISE EXCEPTION 'FAIL portion in a started medical week: %', t; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.meal_plans WHERE id = pl) <> 'confirmed' THEN RAISE EXCEPTION 'FAIL the week went back to review'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.cook_meals(ck, d)) <> 1 THEN RAISE EXCEPTION 'FAIL the cook lost today''s meal'; END IF; n := n + 1;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, portions, expires_at) VALUES (m3, rc, '{}', now() + interval '1 hour') RETURNING id INTO s;
  t := pg_temp.run(cu, format('select mymeal.choose_swap(%L)::text', s));
  IF t NOT LIKE 'ERR 23514%has started%' THEN RAISE EXCEPTION 'FAIL swap in a started medical week: %', t; END IF; n := n + 1;
  -- a week that has not begun can still change, and then goes back to the dietitian
  UPDATE mymeal.meals SET slot_date = slot_date + 4 WHERE plan_id = pl;
  UPDATE mymeal.meal_plans SET start_date = d + 1 WHERE id = pl;
  t := pg_temp.run(cu, format('select mymeal.set_portion(%L, %L, 0.75)::text', m3, p2));
  IF t LIKE 'ERR%' OR (SELECT status FROM mymeal.meal_plans WHERE id = pl) <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL a future week could not change: %', t; END IF; n := n + 1;
  -- an ordinary week can change after it has begun
  UPDATE mymeal.meal_plans SET medical_flag = false, status = 'confirmed', start_date = d - 3 WHERE id = pl;
  t := pg_temp.run(cu, format('select mymeal.set_portion(%L, %L, 1.25)::text', m3, p2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL an ordinary week could not change: %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

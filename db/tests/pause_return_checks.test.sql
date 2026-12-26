-- MYAI-055. A meal that comes back from a pause, or from a cancelled deletion, passes the same checks as one put back by hand (0098).
-- Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; d date := mymeal.india_today(); bad text := '';
  cust uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); h uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); ing text;
  pa uuid := gen_random_uuid(); pf uuid := gen_random_uuid(); s uuid; ps uuid; at timestamptz;
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid(); f3 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.st(p_meal uuid) RETURNS text LANGUAGE sql AS $f$ SELECT status FROM mymeal.meals WHERE id = p_meal $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, diet]) x;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (me, h, 'Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h, me, 'given', 'v0');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e1', 'p1');
  SELECT id INTO ing FROM mymeal.ingredients WHERE NOT upvas_allowed ORDER BY id LIMIT 1;
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rc, ing, 100);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pa, h, d + 10, d + 16, 'confirmed', false, 'e1', 'p1'), (pf, h, d + 20, d + 26, 'pending_dietitian_review', true, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    SELECT x.id, x.pl, rc, x.dt, 'lunch', 1, 'e1', 'p1', clock_timestamp()
    FROM (VALUES (a1, pa, d + 10), (a2, pa, d + 11), (f1, pf, d + 20), (f2, pf, d + 21), (f3, pf, d + 22)) x(id, pl, dt);
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT x, me, 1 FROM unnest(ARRAY[a1, a2, f1, f2, f3]) x;

  -- nothing changed: the meals come back
  PERFORM pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, d + 10, d + 11));
  IF pg_temp.st(a1) <> 'skipped' THEN RAISE EXCEPTION 'FAIL the pause did not stop the meal'; END IF; n := n + 1;
  SELECT id INTO ps FROM mymeal.service_pauses WHERE household_id = h AND cancelled_at IS NULL;
  t := pg_temp.run(cust, format('select mymeal.end_pause(%L)::text', ps));
  IF t <> '2' OR pg_temp.st(a1) <> 'scheduled' THEN RAISE EXCEPTION 'FAIL an unchanged meal did not come back: %', t; END IF; n := n + 1;

  -- a fast added during the pause
  PERFORM pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, d + 10, d + 11));
  SELECT id INTO ps FROM mymeal.service_pauses WHERE household_id = h AND cancelled_at IS NULL;
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type) VALUES (me, 'date', d + 10, 'upvas_food');
  PERFORM pg_temp.run(cust, format('select mymeal.end_pause(%L)::text', ps));
  IF pg_temp.st(a1) = 'scheduled' THEN bad := bad || ' [a dish that breaks a fast came back from a pause]'; ELSE n := n + 1; END IF;
  IF pg_temp.st(a2) <> 'scheduled' THEN bad := bad || ' [the other day did not come back]'; ELSE n := n + 1; END IF;
  DELETE FROM mymeal.fasting_days WHERE profile_id = me;

  -- approved while paused: the dietitian never saw the meal, so it cannot come back
  PERFORM pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, d + 20, d + 20));
  SELECT id INTO ps FROM mymeal.service_pauses WHERE household_id = h AND cancelled_at IS NULL;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at, created_at)
    SELECT pf, diet, 'approved', last_change_at, clock_timestamp() FROM mymeal.meal_plans WHERE id = pf;
  PERFORM pg_temp.run(cust, format('select mymeal.end_pause(%L)::text', ps));
  IF pg_temp.st(f1) = 'scheduled' THEN bad := bad || ' [a meal the dietitian never saw came back from a pause]'; ELSE n := n + 1; END IF;
  -- approved with the meal in the plan, paused afterwards: it comes back
  PERFORM pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, d + 21, d + 21));
  SELECT id INTO ps FROM mymeal.service_pauses WHERE household_id = h AND cancelled_at IS NULL;
  PERFORM pg_temp.run(cust, format('select mymeal.end_pause(%L)::text', ps));
  IF pg_temp.st(f2) <> 'scheduled' THEN bad := bad || ' [a reviewed meal did not come back]'; ELSE n := n + 1; END IF;

  -- the same through pausing the whole subscription
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, period_ends_on) VALUES (h, 'active', 'weekly', d + 40) RETURNING id INTO s;
  PERFORM pg_temp.run(cust, format('select mymeal.pause_subscription(%L)::text', s));
  IF pg_temp.st(f3) <> 'skipped' THEN RAISE EXCEPTION 'FAIL the subscription pause did not stop the meal'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at, created_at)
    SELECT pf, diet, 'approved', last_change_at, clock_timestamp() FROM mymeal.meal_plans WHERE id = pf;
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type) VALUES (me, 'date', d + 11, 'upvas_food');
  PERFORM pg_temp.run(cust, format('select mymeal.resume_subscription(%L)::text', s));
  IF pg_temp.st(f3) = 'scheduled' THEN bad := bad || ' [a meal the dietitian never saw came back when the subscription resumed]'; ELSE n := n + 1; END IF;
  IF pg_temp.st(a2) = 'scheduled' THEN bad := bad || ' [a dish that breaks a fast came back when the subscription resumed]'; ELSE n := n + 1; END IF;
  DELETE FROM mymeal.fasting_days WHERE profile_id = me;
  UPDATE mymeal.subscriptions SET status = 'cancelled', period_ends_on = d - 1 WHERE id = s;

  -- and through a deletion request that is cancelled
  UPDATE mymeal.meals SET status = 'scheduled', skip_reason = NULL, checked_at = clock_timestamp() WHERE id = a1;
  INSERT INTO mymeal.data_requests (household_id, kind, status) VALUES (h, 'delete', 'requested');
  IF pg_temp.st(a1) <> 'skipped' THEN RAISE EXCEPTION 'FAIL the deletion request did not stop the meal'; END IF; n := n + 1;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'peanut', 'severe');
  UPDATE mymeal.data_requests SET status = 'cancelled' WHERE household_id = h;
  IF pg_temp.st(a1) = 'scheduled' THEN bad := bad || ' [an unchecked meal came back after an allergy was added]'; ELSE n := n + 1; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAIL (% ok):%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

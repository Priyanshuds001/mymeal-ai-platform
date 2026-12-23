-- Spec 029: releasing held meals. Needs migrations 0001..0091. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; stamp text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_role text, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
    EXECUTE format('SET LOCAL ROLE %I', p_role);
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'),(ck,'cook','Sunita')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'MOCK home','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h,'A','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p1,'given','1',cust);
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, engine_version, prompt_version) VALUES (rc,'Test dish','Cook it.',30,'e1','p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (m1, pl, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp()), (m2, pl, rc, today, 'dinner', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1,p1,1),(m2,p1,1);
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end)
    VALUES (gen_random_uuid(), h, ck, 'accepted', ARRAY['lunch','dinner'], today, '00:00', '23:59');

  UPDATE mymeal.health_profiles SET weight_kg = 70 WHERE id = p1;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = pl;
  IF NOT (mymeal.meal_held(m1) AND mymeal.meal_held(m2)) THEN RAISE EXCEPTION 'FAIL the change did not hold the meals'; END IF; n := n + 1;
  stamp := pg_temp.run(cust, 'service_role', format('select mymeal.household_health_stamp(%L)', h));

  t := pg_temp.run(cust, 'authenticated', format('select mymeal.release_checked_meals(%L,%L,%L,ARRAY[%L]::uuid[])::text', h, stamp, pl, m1));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-RCK-07 a customer released a meal (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, 'service_role', format('select mymeal.release_checked_meals(%L,%L,%L,ARRAY[%L]::uuid[])::text', h, 'old', pl, m1));
  IF t <> 'ERR 23514' THEN RAISE EXCEPTION 'FAIL AC-RCK-05 a stale check released a meal (%)', t; END IF; n := n + 1;

  t := pg_temp.run(cust, 'service_role', format('select mymeal.release_checked_meals(%L,%L,%L,ARRAY[%L]::uuid[])::text', h, stamp, pl, m1));
  IF t <> '1' OR mymeal.meal_held(m1) OR NOT mymeal.meal_held(m2) THEN RAISE EXCEPTION 'FAIL only the passed meal is released (%)', t; END IF; n := n + 1;
  IF (SELECT open_unsafe_flags FROM mymeal.meal_plans WHERE id = pl) <> 1 THEN RAISE EXCEPTION 'FAIL the flag went while a meal is held'; END IF; n := n + 1;
  t := pg_temp.run(ck, 'authenticated', 'select mymeal.cook_today()::text');
  IF position(m1::text in t) = 0 OR position(m2::text in t) > 0 THEN RAISE EXCEPTION 'FAIL AC-RCK-02 the cook sees the wrong meals'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = ck AND message LIKE 'Lunch "Test dish" on % is ready to cook again.') THEN
    RAISE EXCEPTION 'FAIL AC-RCK-10 the cook was not told'; END IF; n := n + 1;

  t := pg_temp.run(cust, 'service_role', format('select mymeal.release_checked_meals(%L,%L,%L,ARRAY[%L]::uuid[])::text', h, stamp, pl, m2));
  IF t <> '1' OR (SELECT open_unsafe_flags FROM mymeal.meal_plans WHERE id = pl) <> 0 THEN RAISE EXCEPTION 'FAIL the flag stayed with nothing held (%)', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % checks', n;
END $t$;

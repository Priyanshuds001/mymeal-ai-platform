-- Spec 016 part D (AC-CKR-11). Needs migrations 0001..0045. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'),(ck,'cook','Sunita') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h,cust,'K');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p,h,'Asha','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p,'given','1',cust);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (h, ck, 'accepted', ARRAY['breakfast','lunch'], today, '08:00', '09:00');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 3, 'in_progress', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version) VALUES (m1, pl, today, 'breakfast', 'e', 'p'), (m2, pl, today, 'lunch', 'e', 'p');
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1,p,1),(m2,p,1);
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (m1, 'preparing', ck), (m2, 'preparing', ck);

  IF pg_temp.run(ck, 'select count(*)::text from mymeal.dish_checks') NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL the cook reads checks'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('insert into mymeal.dish_checks (meal_id, cook_id, dish, profile_id, ok) values (%L, %L, ''x'', %L, true) returning 1::text', m1, ck, p)) NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL the cook wrote a check'; END IF; n := n + 1;
  INSERT INTO mymeal.dish_checks (meal_id, cook_id, dish, profile_id, ok, reason) VALUES
    (m1, ck, 'poha with peanuts', p, false, 'contains peanut, which Asha avoids'), (m1, ck, 'vegetable upma', p, true, null);

  t := pg_temp.run(ck, format('select mymeal.cook_save_log(gen_random_uuid(), %L, %L::jsonb)::text', m1, jsonb_build_object('made', jsonb_build_array(jsonb_build_object('name', 'Poha with peanuts', 'for', jsonb_build_array(p))))));
  IF t NOT LIKE 'ERR 23514%contains peanut, which Asha avoids%' THEN RAISE EXCEPTION 'FAIL unsafe dish saved %', t; END IF; n := n + 1;
  -- MYAI-001: naming nobody means it could be for anyone
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(gen_random_uuid(), %L, %L::jsonb)::text', m1, jsonb_build_object('made', jsonb_build_array(jsonb_build_object('name', 'Poha with peanuts', 'for', '[]'::jsonb)))));
  IF t NOT LIKE 'ERR 23514%contains peanut, which Asha avoids%' THEN RAISE EXCEPTION 'FAIL unsafe dish for nobody saved %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(gen_random_uuid(), %L, %L::jsonb)::text', m1, jsonb_build_object('made', jsonb_build_array(
         jsonb_build_object('name', 'Vegetable upma', 'for', jsonb_build_array(p)), jsonb_build_object('name', 'Aunty special', 'for', jsonb_build_array(p))), 'tags', jsonb_build_array('Someone unwell'))));
  IF t LIKE 'ERR%' OR (t::jsonb -> 'unchecked') <> '["Aunty special"]'::jsonb THEN RAISE EXCEPTION 'FAIL checked and typed dishes %', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h AND type = 'allergy_safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL someone unwell is missing from the safety log (%)', c; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(gen_random_uuid(), %L, %L::jsonb)::text', m2, jsonb_build_object('made', jsonb_build_array(jsonb_build_object('name', 'Vegetable upma', 'for', jsonb_build_array(p))))));
  IF t LIKE 'ERR%' OR (t::jsonb -> 'unchecked') <> '["Vegetable upma"]'::jsonb THEN RAISE EXCEPTION 'FAIL a check for another meal counted %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

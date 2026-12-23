-- Spec 008 against the database. Needs migrations 0001..0038.
-- One DO block; a failed check raises "FAIL ..."; success ends with ERROR "PASSED n assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); h uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); a uuid := gen_random_uuid(); cid uuid := gen_random_uuid(); ing text; logdoc jsonb;
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck, ck2]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'),(ck,'cook','Sunita'),(ck2,'cook','Other')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck,'Baner','approved'),(ck2,'Baner','approved')
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'Kulkarni','Baner');
  INSERT INTO mymeal.household_addresses (household_id, address_line, access_notes) VALUES (h,'B-12 Test Towers','Ring twice');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder, conditions, weight_kg) VALUES (p1,h,'Asha','self',true, ARRAY['diabetes'], 61),(p2,h,'Rohan','son',false,'{}',40);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p1,'given','1',cust),(h,p2,'given','1',cust);
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1,'peanut','severe');
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, engine_version, prompt_version) VALUES (rc,'Test bhurji','Cook it.',30,'e1','p1');
  SELECT id INTO ing FROM mymeal.ingredients ORDER BY id LIMIT 1;
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rc, ing, 100);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, reasons) VALUES (pl, h, today, today + 6, 'confirmed', 'e1', 'p1', '{medical condition}');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (m1, pl, rc, today, 'breakfast', 1, 'e1', 'p1', clock_timestamp()), (m2, pl, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1,p1,1),(m2,p1,1),(m2,p2,0.5);
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (a, h, ck, 'requested', ARRAY['breakfast','lunch'], today, '00:00', '23:59');

  -- AC-COOK-11: a request shows area and counts, no name and no address
  t := pg_temp.run(ck, 'select mymeal.cook_jobs()::text');
  IF t NOT LIKE '%Baner%' OR t LIKE '%Kulkarni%' OR t LIKE '%Test Towers%' OR t LIKE '%diabetes%' THEN RAISE EXCEPTION 'FAIL AC-COOK-11 job card (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_visit(%L)::text', m2));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a visit opened before accepting (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L, true)::text', a));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL accept (%)', t; END IF; n := n + 1;

  -- AC-COOK-15, 17: today has both meals, members, no address
  t := pg_temp.run(ck, 'select mymeal.cook_today()::text');
  j := t::jsonb;
  IF jsonb_array_length(j->'visits') <> 2 OR t NOT LIKE '%Kulkarni%' OR t LIKE '%Test Towers%' THEN RAISE EXCEPTION 'FAIL AC-COOK-15 today (%)', t; END IF; n := n + 1;

  -- AC-COOK-02, 19: the visit has what cooking needs and nothing about health
  t := pg_temp.run(ck, format('select mymeal.cook_visit(%L)::text', m2));
  IF t NOT LIKE '%Test Towers%' OR t NOT LIKE '%peanut%' OR t NOT LIKE '%Test bhurji%' THEN RAISE EXCEPTION 'FAIL visit content (%)', t; END IF; n := n + 1;
  IF t LIKE '%diabetes%' OR t LIKE '%severe%' OR t LIKE '%weight%' THEN RAISE EXCEPTION 'FAIL AC-COOK-02 health detail shown (%)', t; END IF; n := n + 1;
  IF (t::jsonb->'ingredients'->0->>'grams')::numeric <> 150 THEN RAISE EXCEPTION 'FAIL ingredient total (%)', t; END IF; n := n + 1;

  -- AC-COOK-03, 04: another cook gets nothing
  t := pg_temp.run(ck2, format('select mymeal.cook_visit(%L)::text', m2));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-COOK-01 another cook opened the visit (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck2, 'select jsonb_array_length(mymeal.cook_today()->''visits'')::text');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL another cook sees visits (%)', t; END IF; n := n + 1;

  -- serving needs a start and a log
  t := pg_temp.run(ck, format('select mymeal.cook_serve_meal(%L, true, true, true)::text', m2));
  IF t <> 'ERR 23514' THEN RAISE EXCEPTION 'FAIL served without a start (%)', t; END IF; n := n + 1;

  -- AC-COOK-22: start records one event
  PERFORM pg_temp.run(ck, format('select mymeal.cook_start_meal(%L)::text', m2));
  PERFORM pg_temp.run(ck, format('select mymeal.cook_start_meal(%L)::text', m2));
  SELECT count(*) INTO c FROM mymeal.meal_status_events WHERE meal_id = m2 AND status = 'preparing';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-COOK-22 start events (%)', c; END IF; n := n + 1;

  -- AC-COOK-28, 29, 32, 35: the log
  logdoc := jsonb_build_object(
    'leftovers', jsonb_build_array(jsonb_build_object('dish', 'Test bhurji', 'halves', 2, 'by', jsonb_build_array(p1, p2))),
    'made', jsonb_build_array(jsonb_build_object('name', 'Test bhurji', 'amount', 1, 'for', jsonb_build_array(p1)), jsonb_build_object('name', 'Kheer', 'amount', 1, 'for', jsonb_build_array(p1))),
    'stock', jsonb_build_array(jsonb_build_object('item', ing, 'level', 'Almost gone'), jsonb_build_object('item', 'No such thing', 'level', 'Low')),
    'bought', '[]'::jsonb, 'note', 'Child felt sick', 'tags', jsonb_build_array('Someone unwell'));
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(%L, %L, %L::jsonb)::text', cid, m2, logdoc));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL log not saved (%)', t; END IF; n := n + 1;
  j := t::jsonb;
  IF j->>'status' <> 'saved' OR NOT (j->'unchecked') ? 'Kheer' OR (j->'unchecked') ? 'Test bhurji' THEN RAISE EXCEPTION 'FAIL AC-COOK-28 checked dishes (%)', t; END IF; n := n + 1;
  IF NOT (j->'stockNotSaved') ? 'No such thing' THEN RAISE EXCEPTION 'FAIL unknown stock item (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(%L, %L, %L::jsonb)::text', cid, m2, logdoc));
  SELECT count(*) INTO c FROM mymeal.visit_logs WHERE meal_id = m2;
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-COOK-35 retry (% %)', t, c; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(%L, %L, %L::jsonb)::text', gen_random_uuid(), m2, logdoc));
  IF t <> 'ERR 23505' THEN RAISE EXCEPTION 'FAIL AC-COOK-33 second submit (%)', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.leftover_entries WHERE meal_id = m2 AND portion = 0.5;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL leftovers shared (%)', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h AND type = 'allergy_safety' AND cook_id = ck;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-COOK-32 complaint (%)', c; END IF; n := n + 1;

  -- AC-COOK-38, 39, 40
  t := pg_temp.run(ck, format('select mymeal.cook_serve_meal(%L, true, false, true)::text', m2));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL served without all three checks (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_serve_meal(%L, true, true, true)::text', m2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL serve (%)', t; END IF; n := n + 1;
  SELECT status INTO t FROM mymeal.meals WHERE id = m2;
  IF t <> 'served' THEN RAISE EXCEPTION 'FAIL AC-COOK-39 status (%)', t; END IF; n := n + 1;

  -- board 69: the stock check saves for the cook's own home only
  t := pg_temp.run(ck, format('select mymeal.cook_stock_check(%L, %L::jsonb)::text', m1, jsonb_build_array(jsonb_build_object('item', ing, 'level', 'Out'))));
  SELECT count(*) INTO c FROM mymeal.stock_levels WHERE household_id = h AND level = 'finished';
  IF t <> '1' OR c <> 1 THEN RAISE EXCEPTION 'FAIL stock check (% %)', t, c; END IF; n := n + 1;
  t := pg_temp.run(ck2, format('select mymeal.cook_stock_check(%L, ''[]''::jsonb)::text', m1));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL another cook saved a stock check (%)', t; END IF; n := n + 1;

  -- 0089: confirming the ingredients takes what was used off what the home bought
  INSERT INTO mymeal.grocery_lists (household_id, plan_id, sent_to_cook_at) VALUES (h, pl, clock_timestamp());
  INSERT INTO mymeal.grocery_items (list_id, household_id, ingredient_id, grams, state) SELECT id, h, ing, 500, 'ready' FROM mymeal.grocery_lists WHERE plan_id = pl;
  t := pg_temp.run(ck, format('select mymeal.cook_confirm_ingredients(%L, ARRAY[%L])::text', m1, ing));
  t := pg_temp.run(ck, format('select mymeal.cook_confirm_ingredients(%L, ARRAY[%L])::text', m1, ing));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL confirm list (%)', t; END IF; n := n + 1;
  j := pg_temp.run(ck, format('select mymeal.cook_home_stock(%L)::text', m1))::jsonb;
  IF (j->0->>'usedToday')::numeric <> 100 OR (j->0->>'left')::numeric <> 400 THEN RAISE EXCEPTION 'FAIL stock left (%)', j; END IF; n := n + 1;
  t := pg_temp.run(ck2, format('select mymeal.cook_home_stock(%L)::text', m1));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL another cook read the stock (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_confirm_ingredients(%L, ARRAY[''no-such''])::text', m1));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL unknown ingredient (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, 'select mymeal.cook_schedule(mymeal.india_today(), mymeal.india_today())::text');
  IF t NOT LIKE '%Kulkarni%' THEN RAISE EXCEPTION 'FAIL schedule names the home (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, 'select mymeal.update_my_cook_profile(''Aundh'', 6, ARRAY[''Hindi''], ARRAY[''Gujarati''], ''{}'')::text');
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id = ck AND area = 'Aundh' AND experience_years = 6;
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL profile edit (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, 'select mymeal.update_my_cook_profile(''Aundh'', 6, ARRAY[''Hindi''], ARRAY[''Gujarati''], ''{}'')::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer edited a cook profile (%)', t; END IF; n := n + 1;

  -- nothing is writable directly
  t := pg_temp.run(ck, format('insert into mymeal.visit_logs (client_id, meal_id, household_id, cook_id, log) values (gen_random_uuid(), %L, %L, %L, ''{}'') returning ''wrote''', m1, h, ck));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a log was written directly (%)', t; END IF; n := n + 1;

  -- AC-COOK-03: a switched-off cook reads nothing
  UPDATE mymeal.users SET active = false WHERE id = ck;
  t := pg_temp.run(ck, 'select mymeal.cook_today()::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-COOK-03 switched off (%)', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

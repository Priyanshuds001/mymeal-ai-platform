-- Spec 015: AC-GAP-01 to 07 against the database. Needs migrations 0001..0034.
-- One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;  c int;  t text;  r text;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();  ck1 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();     mserved uuid := gen_random_uuid();
  doc jsonb;
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN res := SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, ck1]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(ck1,'cook',NULL,'Sunita')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true),(p2,h2,'Ravi','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1,p1,'given','1',cust1),(h2,p2,'given','1',cust2);

  -- ===== AC-GAP-01, 02, 03 the new answers are saved through the household document =====
  doc := jsonb_build_object('members', jsonb_build_array(jsonb_build_object('id', p1, 'name', 'Asha', 'relation', 'self', 'isAccountHolder', true,
    'sex', 'undisclosed', 'workType', 'shift', 'exerciseTime', 'evening', 'cuisines', jsonb_build_array('Bengali'), 'dislikes', jsonb_build_array('okra'),
    'spice', 'hot', 'mealsAtHome', jsonb_build_array('dinner'))));
  t := pg_temp.as_user(cust1, format('select mymeal.save_household_answers(%L, 0, %L::jsonb, %L::jsonb, %L::jsonb)', h1, doc, '[]', '[]'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-GAP-01 the save was refused (%)', t; END IF;  n := n + 1;
  SELECT concat_ws('|', sex, work_type, exercise_time, array_to_string(cuisines, ','), array_to_string(dislikes, ','), spice, array_to_string(meals_at_home, ','))
    INTO r FROM mymeal.health_profiles WHERE id = p1;
  IF r <> 'undisclosed|shift|evening|Bengali|okra|hot|dinner' THEN RAISE EXCEPTION 'FAIL AC-GAP-02 saved as %', r; END IF;  n := n + 1;
  BEGIN
    UPDATE mymeal.health_profiles SET sex = 'robot' WHERE id = p1;
    RAISE EXCEPTION 'FAIL AC-GAP-03 an unknown sex was stored';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;

  -- ===== AC-GAP-07 another household cannot read the new columns =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.health_profiles WHERE id = p1;
  RESET ROLE;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-GAP-07 another household read this person'; END IF;  n := n + 1;

  -- ===== AC-GAP-04 cook stars =====
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, fasting) VALUES (pl, h1, today, today + 6, 'validated', 'e1', 'p1',
    jsonb_build_array(jsonb_build_object('memberId', p1, 'day', 0, 'type', 'upvas_food'), jsonb_build_object('memberId', p1, 'day', 4, 'type', 'upvas_food')));
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES (mserved, pl, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (mserved, p1, 1);
  UPDATE mymeal.meals SET status = 'served' WHERE id = mserved;
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id, created_at) VALUES (mserved, 'served', ck1, now() - interval '1 hour');
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 4, %L, %L, null, 9)', mserved, 'just_right', '{}'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-GAP-04 nine stars were accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 4, %L, %L, null, 5)', mserved, 'just_right', '{}'));
  SELECT cook_stars INTO c FROM mymeal.meal_ratings WHERE meal_id = mserved;
  IF t <> 'ok' OR c IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'FAIL AC-GAP-04 stars not saved (% %)', t, c; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ck1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_ratings WHERE meal_id = mserved;
  RESET ROLE;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-GAP-04 the cook read a rating'; END IF;  n := n + 1;

  -- ===== AC-GAP-05 removing a fast day =====
  t := pg_temp.as_user(cust2, format('select mymeal.remove_fast_day(%L, %L, 4)', pl, p1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GAP-05 another household removed a fast (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.remove_fast_day(%L, %L, 0)', pl, p1));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-GAP-05 removed after the cut-off (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.remove_fast_day(%L, %L, 4)', pl, p1));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-GAP-05 a future fast was not removed (%)', t; END IF;  n := n + 1;
  SELECT jsonb_array_length(fasting) INTO c FROM mymeal.meal_plans WHERE id = pl;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-GAP-05 the wrong entries were removed (% left)', c; END IF;  n := n + 1;

  -- ===== AC-GAP-06 the address belongs to the household owner =====
  t := pg_temp.as_user(cust1, format('insert into mymeal.household_addresses (household_id, address_line) values (%L, %L) on conflict (household_id) do update set address_line = excluded.address_line', h1, 'Baner, Pune'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-GAP-06 the owner could not save the address (%)', t; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.household_addresses WHERE household_id = h1;
  RESET ROLE;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-GAP-06 another household read the address'; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ck1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.household_addresses WHERE household_id = h1;
  RESET ROLE;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-GAP-06 a cook with no accepted assignment read the address'; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

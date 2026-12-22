-- Spec 016 part A (AC-CKR-01 to 06). Needs migrations 0001..0041. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); h2 uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m1 uuid := gen_random_uuid();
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
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved'),(ck2,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'Kulkarni','Baner'),(h2,cust,'Sharma','Kothrud');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version) VALUES (m1, pl, today, 'lunch', 'e', 'p');
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end)
    VALUES (h, ck, 'accepted', ARRAY['lunch'], today, '11:00', '13:00'), (h2, ck, 'requested', ARRAY['dinner'], today, '18:30', '20:00');

  -- AC-CKR-01 schedule
  t := pg_temp.run(ck, format('select mymeal.cook_schedule(%L, %L)::text', today, today));
  j := t::jsonb -> 0;
  IF jsonb_array_length(j -> 'visits') <> 2 OR t LIKE '%address%' OR t LIKE '%Sharma%' THEN RAISE EXCEPTION 'FAIL schedule %', t; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.cook_schedule(%L, %L)::text', today, today + 200)) <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL range'; END IF; n := n + 1;

  -- AC-CKR-02 availability
  t := pg_temp.run(ck, 'select mymeal.set_cook_availability(array[''0-morning'',''0-evening'',''2-afternoon''])::text');
  SELECT count(*) INTO c FROM mymeal.availability WHERE cook_id = ck;
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL availability % %', t, c; END IF; n := n + 1;
  t := pg_temp.run(ck, 'select array_to_string(mymeal.cook_availability(), '','')');
  IF t <> '0-morning,0-evening,2-afternoon' THEN RAISE EXCEPTION 'FAIL availability read %', t; END IF; n := n + 1;
  IF pg_temp.run(ck, 'select mymeal.set_cook_availability(array[''9-night''])::text') <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL bad slot'; END IF; n := n + 1;

  -- AC-CKR-03 leave
  t := pg_temp.run(ck, format('select mymeal.request_cook_leave(array[%L]::date[], ''Family'')::text', today + 2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL leave %', t; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.request_cook_leave(array[%L]::date[], ''Family'')::text', today + 2)) <> 'ERR 23505' THEN RAISE EXCEPTION 'FAIL twice'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.request_cook_leave(array[%L]::date[], ''Family'')::text', today)) <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL today'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('update mymeal.cook_leave set status = ''approved'' where cook_id = %L returning 1', ck)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL self approve'; END IF; n := n + 1;
  t := pg_temp.run(ck2, 'select count(*)::text from mymeal.cook_leave');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL other cook sees leave %', t; END IF; n := n + 1;

  -- AC-CKR-04 ratings: no comment leaves the database
  INSERT INTO mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment, cook_stars) VALUES (m1, h, ck, 4, 'just_right', ARRAY['on_time'], 'my sugar is high', 5);
  t := pg_temp.run(ck, 'select mymeal.cook_ratings()::text');
  j := t::jsonb;
  IF (j ->> 'count')::int <> 1 OR (j ->> 'average')::numeric <> 5 OR (j ->> 'taste')::numeric <> 4 OR t LIKE '%sugar%' OR t LIKE '%Kulkarni%' THEN RAISE EXCEPTION 'FAIL ratings %', t; END IF; n := n + 1;

  -- AC-CKR-05 reports
  t := pg_temp.run(ck, format('select mymeal.raise_cook_report(''safety'', ''Peanut oil on the shelf'', %L)::text', h));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h AND cook_id = ck AND priority = 'safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL safety report % %', t, c; END IF; n := n + 1;
  t := pg_temp.run(ck, 'select mymeal.raise_cook_report(''app'', ''The screen froze'')::text');
  SELECT count(*) INTO c FROM mymeal.complaints WHERE cook_id = ck;
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL app report % %', t, c; END IF; n := n + 1;
  IF pg_temp.run(ck2, format('select mymeal.raise_cook_report(''household'', ''x'', %L)::text', h)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL not their home'; END IF; n := n + 1;
  t := pg_temp.run(ck, 'select jsonb_array_length(mymeal.cook_report_list())::text');
  IF t <> '2' THEN RAISE EXCEPTION 'FAIL my reports %', t; END IF; n := n + 1;

  -- AC-CKR-06 profile
  j := pg_temp.run(ck, 'select mymeal.cook_me()::text')::jsonb;
  IF (j ->> 'reviews')::int <> 1 OR (j ->> 'leaveRequests')::int <> 1 OR jsonb_array_length(j -> 'availableDays') <> 2 THEN RAISE EXCEPTION 'FAIL me %', j; END IF; n := n + 1;

  SELECT string_agg(proname, ',') INTO t FROM pg_proc WHERE pronamespace = 'mymeal'::regnamespace AND has_function_privilege('anon', oid, 'execute')
    AND proname IN ('cook_schedule','set_cook_availability','cook_availability','request_cook_leave','cook_leave_list','cook_ratings','raise_cook_report','cook_report_list','cook_homes','cook_me');
  IF t IS NOT NULL THEN RAISE EXCEPTION 'FAIL anon can run %', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

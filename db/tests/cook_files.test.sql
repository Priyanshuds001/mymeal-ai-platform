-- Spec 016 part C (AC-CKR-10). Needs migrations 0001..0044. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  p1 text; p2 text; pd text;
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
  p1 := ck || '/meal_photo/a.jpg'; p2 := ck || '/meal_photo/b.jpg'; pd := ck || '/photo_id/c.jpg';
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck, ck2, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'Cust'),(ck,'cook',NULL,'Sunita'),(ck2,'cook',NULL,'Other'),(ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved'),(ck2,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h,cust,'K');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 3, 'in_progress', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version) VALUES (m1, pl, today, 'lunch', 'e', 'p'), (m2, pl, today, 'dinner', 'e', 'p');
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (m1, 'preparing', ck);

  IF (SELECT public FROM storage.buckets WHERE id = 'cook-files') IS DISTINCT FROM false THEN RAISE EXCEPTION 'FAIL the bucket is not private'; END IF; n := n + 1;
  t := pg_temp.run(ck, format('insert into storage.objects (bucket_id, name) values (%L, %L), (%L, %L), (%L, %L) returning 1', 'cook-files', p1, 'cook-files', p2, 'cook-files', pd));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL own upload %', t; END IF; n := n + 1;
  IF pg_temp.run(ck2, format('insert into storage.objects (bucket_id, name) values (%L, %L) returning 1', 'cook-files', ck || '/photo_id/x.jpg')) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL wrote into another folder'; END IF; n := n + 1;
  IF pg_temp.run(cust, format('insert into storage.objects (bucket_id, name) values (%L, %L) returning 1', 'cook-files', cust || '/photo_id/x.jpg')) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer uploaded'; END IF; n := n + 1;
  IF pg_temp.run(ck, 'select count(*)::text from storage.objects where bucket_id = ''cook-files''') <> '3' THEN RAISE EXCEPTION 'FAIL cannot read own'; END IF; n := n + 1;
  IF pg_temp.run(ck2, format('select count(*)::text from storage.objects where bucket_id = %L and name like %L', 'cook-files', ck || '/%')) <> '0' THEN RAISE EXCEPTION 'FAIL another cook can read'; END IF; n := n + 1;
  IF pg_temp.run(cust, format('select count(*)::text from storage.objects where bucket_id = %L and name like %L', 'cook-files', ck || '/%')) <> '0' THEN RAISE EXCEPTION 'FAIL a customer can read'; END IF; n := n + 1;
  IF pg_temp.run(ops, format('select count(*)::text from storage.objects where bucket_id = %L and name like %L', 'cook-files', ck || '/%')) <> '3' THEN RAISE EXCEPTION 'FAIL admin cannot read'; END IF; n := n + 1;

  -- "Keep my meal photos" is off until the home turns it on
  IF pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L, %L)::text', 'meal_photo', p1, m1)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL photo kept without consent'; END IF; n := n + 1;
  INSERT INTO mymeal.privacy_choices (household_id, choice, is_on, recorded_by) VALUES (h, 'meal_photos', true, cust);
  t := pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L, %L)::text', 'meal_photo', p1, m1));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL meal photo %', t; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L, %L)::text', 'meal_photo', p2, m1)) <> 'ERR 23505' THEN RAISE EXCEPTION 'FAIL second photo'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L, %L)::text', 'meal_photo', p2, m2)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL photo of a meal not cooked'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L)::text', 'photo_id', ck || '/photo_id/missing.jpg')) <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL a file that was not uploaded'; END IF; n := n + 1;
  IF pg_temp.run(ck2, format('select mymeal.add_cook_file(%L, %L)::text', 'photo_id', pd)) <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL claimed another cook''s file'; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.add_cook_file(%L, %L)::text', 'photo_id', pd));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL document %', t; END IF; n := n + 1;
  IF pg_temp.run(ck, 'select mymeal.cook_file_list()::text') NOT LIKE '%photo_id%' THEN RAISE EXCEPTION 'FAIL list'; END IF; n := n + 1;
  IF pg_temp.run(ck2, 'select mymeal.cook_file_list()::text') <> '[]' THEN RAISE EXCEPTION 'FAIL another cook''s list'; END IF; n := n + 1;
  IF has_function_privilege('anon', 'mymeal.add_cook_file(text,text,uuid)', 'execute') THEN RAISE EXCEPTION 'FAIL anon can run'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

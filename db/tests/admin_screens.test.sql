-- Spec 007 part A, part 2: the functions behind the admin screens. Needs migrations 0001..0039.
-- One DO block. A failed check raises "FAIL ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); support uuid := gen_random_uuid();
  ckA uuid := gen_random_uuid();  ckB uuid := gen_random_uuid(); ckP uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();   p1 uuid := gen_random_uuid();
  a1 uuid;
  v jsonb;
  items text := '[{"meal":"lunch","visitStart":"11:00","visitEnd":"12:00"},{"meal":"dinner","visitStart":"18:30","visitEnd":"19:30"}]';
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE; END;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $f$
  DECLARE r jsonb;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO r;
    RESET ROLE;
    RETURN r;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust,ops,support,ckA,ckB,ckP]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust,'customer',NULL,'Cust'),(ops,'admin','operations','Ops'),(support,'admin','support','Support'),
    (ckA,'cook',NULL,'Screen Cook A'),(ckB,'cook',NULL,'Screen Cook B'),(ckP,'cook',NULL,'Screen Cook P')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, documents, background_recorded) VALUES
    (ckA,'Baner','approved','[]',true),(ckB,'Baner','approved','[]',true),(ckP,'Baner','submitted','[]',false)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = EXCLUDED.verification_status, documents = EXCLUDED.documents, background_recorded = EXCLUDED.background_recorded;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust,'Screen Home','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name) VALUES (p1,h1,'Person');
  INSERT INTO mymeal.member_meals (profile_id, meal_slot) VALUES (p1,'lunch'),(p1,'dinner');

  -- reads are for operations and super admin only
  IF pg_temp.as_user(support, 'SELECT mymeal.admin_homes()') <> '42501' THEN RAISE 'FAIL support must not read homes for assignment'; END IF; n := n + 1;
  IF pg_temp.as_user(cust, 'SELECT mymeal.admin_logs(current_date, current_date)') <> '42501' THEN RAISE 'FAIL a customer must not read the admin logs'; END IF; n := n + 1;
  v := pg_temp.val_as(ops, 'SELECT mymeal.admin_homes()');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) x WHERE x ->> 'id' = h1::text AND x ->> 'people' = '1' AND jsonb_array_length(x -> 'meals') = 2) THEN
    RAISE 'FAIL the home is listed with its people and meals'; END IF; n := n + 1;

  v := pg_temp.val_as(ops, 'SELECT mymeal.admin_logs(current_date - 7, current_date)');
  IF jsonb_typeof(v) IS DISTINCT FROM 'array' THEN RAISE 'FAIL operations reads the meal logs'; END IF; n := n + 1;

  -- verification checks move the application one step at a time
  IF pg_temp.as_user(support, format('SELECT mymeal.set_cook_check(%L, ''photo_id'', ''done'')', ckP)) <> '42501' THEN RAISE 'FAIL support must not mark checks'; END IF; n := n + 1;
  PERFORM pg_temp.as_user(ops, format('SELECT mymeal.set_cook_check(%L, %L, ''done'')', ckP, k)) FROM unnest(ARRAY['photo_id','address_proof','food_certificate']) k;
  IF (SELECT verification_status FROM mymeal.cook_profiles WHERE user_id = ckP) <> 'documents_checked' THEN RAISE 'FAIL documents checked after the three documents'; END IF; n := n + 1;
  PERFORM pg_temp.as_user(ops, format('SELECT mymeal.set_cook_check(%L, ''police'', ''done'')', ckP));
  IF (SELECT verification_status FROM mymeal.cook_profiles WHERE user_id = ckP) <> 'background_check' THEN RAISE 'FAIL background recorded after the police check'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.cook_reviews WHERE cook_id = ckP) <> 2 THEN RAISE 'FAIL each step is kept in cook_reviews'; END IF; n := n + 1;

  -- assign: one row for each meal, both or neither
  IF pg_temp.as_user(ops, format('SELECT mymeal.assign_home(%L, %L, %L, NULL, %L)', h1, items, today, ckP)) <> '23514' THEN RAISE 'FAIL an unapproved cook is refused'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.assignments WHERE household_id = h1) THEN RAISE 'FAIL a refused assignment leaves nothing behind'; END IF; n := n + 1;
  IF pg_temp.as_user(ops, format('SELECT mymeal.assign_home(%L, %L, %L, NULL, %L)', h1, items, today - 1, ckA)) <> '22023' THEN RAISE 'FAIL a past date is refused'; END IF; n := n + 1;
  IF pg_temp.as_user(ops, format('SELECT mymeal.assign_home(%L, %L, %L, NULL, %L)', h1, items, today, ckA)) <> 'ok' THEN RAISE 'FAIL assign both meals'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.assignments WHERE household_id = h1 AND status = 'requested' AND cook_id = ckA) <> 2 THEN RAISE 'FAIL one request for each meal'; END IF; n := n + 1;

  -- replace from tomorrow: the old one ends today, a new request starts tomorrow
  SELECT id INTO a1 FROM mymeal.assignments WHERE household_id = h1 AND meals = ARRAY['lunch'] AND status = 'requested';
  IF pg_temp.as_user(ops, format('SELECT mymeal.replace_cook(%L, %L, %L)', a1, ckB, today + 1)) <> 'ok' THEN RAISE 'FAIL replace the cook'; END IF; n := n + 1;
  IF (SELECT end_date FROM mymeal.assignments WHERE id = a1) <> today THEN RAISE 'FAIL the old assignment ends the day before'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.assignments WHERE household_id = h1 AND cook_id = ckB AND start_date = today + 1 AND status = 'requested') THEN RAISE 'FAIL the new request starts on the date'; END IF; n := n + 1;

  -- stop after today sends the home back to the queue
  SELECT id INTO a1 FROM mymeal.assignments WHERE household_id = h1 AND meals = ARRAY['dinner'] AND status = 'requested';
  IF pg_temp.as_user(ops, format('SELECT mymeal.stop_assignment_after_today(%L)', a1)) <> 'ok' THEN RAISE 'FAIL stop after today'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.assignments WHERE household_id = h1 AND status = 'needs_assignment' AND start_date = today + 1 AND meals = ARRAY['dinner']) THEN RAISE 'FAIL the home is back in the queue'; END IF; n := n + 1;

  -- PIN reset keeps the sign-in name and is audit-logged
  IF pg_temp.as_user(support, format('SELECT mymeal.reset_cook_pin(%L, ''4271'')', ckA)) <> '42501' THEN RAISE 'FAIL support must not reset a PIN'; END IF; n := n + 1;
  IF pg_temp.as_user(ops, format('SELECT mymeal.reset_cook_pin(%L, ''4271'')', ckA)) <> 'ok' THEN RAISE 'FAIL reset the PIN'; END IF; n := n + 1;
  IF pg_temp.val_as(ops, format('SELECT mymeal.cook_pin_info(%L)', ckA)) ->> 'name' <> 'Screen Cook A' THEN RAISE 'FAIL the sign-in name is kept'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

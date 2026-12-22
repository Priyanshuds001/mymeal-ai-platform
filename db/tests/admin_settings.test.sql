-- Spec 018 part C (AC-ADX-09 to 14). Needs migrations 0001..0054. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; a jsonb; home uuid; plan uuid; meal uuid; area uuid; d date := (now() at time zone 'Asia/Kolkata')::date;
  boss uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ops, cust, cook]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN boss THEN 'super_admin' ELSE 'operations' END WHERE id IN (boss, ops);
  UPDATE mymeal.users SET role = 'cook', full_name = 'TEST cook' WHERE id = cook;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'TEST area', 'approved');

  t := pg_temp.run(ops, 'select mymeal.admin_settings()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations read settings %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select mymeal.admin_save_area(null, ''X'', ''{}'', 1, ''open'')::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations added an area %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select mymeal.admin_save_prices(''[]'', 7)::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations set prices %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select count(*)::text from mymeal.service_areas');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL the table is open %', t; END IF; n := n + 1;

  t := pg_temp.run(boss, 'select mymeal.admin_save_area(null, ''TEST area'', ''{41}'', 1, ''open'')::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL bad pin %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_save_area(null, '' TEST area '', ''{411045}'', 1, ''open'')::text');
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL add area %', t; END IF; n := n + 1;
  area := t::uuid;
  t := pg_temp.run(boss, 'select mymeal.admin_save_area(null, ''test AREA'', ''{}'', 1, ''open'')::text');
  IF t NOT LIKE 'ERR 23505%' THEN RAISE EXCEPTION 'FAIL same name twice %', t; END IF; n := n + 1;
  j := pg_temp.run(boss, 'select mymeal.admin_settings()::text')::jsonb;
  SELECT x INTO a FROM jsonb_array_elements(j->'areas') x WHERE x->>'id' = area::text;
  IF a->>'name' <> 'TEST area' OR (a->>'cooks')::int <> 1 OR a->'pins' <> '["411045"]'::jsonb THEN RAISE EXCEPTION 'FAIL area %', a; END IF; n := n + 1;

  t := pg_temp.run(boss, format('select mymeal.admin_save_settings(%L::uuid[], %L::uuid[], 30, 20)::text', '{}', '{' || area || '}'));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL no show before late %', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.service_areas WHERE id = area AND status = 'open';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL a refused save changed the area'; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.admin_save_settings(%L::uuid[], %L::uuid[], 30, 90)::text', '{}', '{' || area || '}'));
  SELECT count(*) INTO c FROM mymeal.service_areas WHERE id = area AND status = 'waitlist';
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL switch off %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select mymeal.visit_limits()::text');
  IF t::jsonb <> '{"late": 30, "noShow": 90}'::jsonb THEN RAISE EXCEPTION 'FAIL limits %', t; END IF; n := n + 1;

  -- the saved late limit is the one the on-time figure uses
  INSERT INTO mymeal.households (owner_id, name) VALUES (cust, 'TEST home') RETURNING id INTO home;
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (home, d - 3, d, 'confirmed', 't', 't') RETURNING id INTO plan;
  INSERT INTO mymeal.assignments (household_id, plan_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (home, plan, cook, 'active', d - 3, '{lunch}', '12:00', '13:00');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 2, 'lunch', 't', 't') RETURNING id INTO meal;
  INSERT INTO mymeal.meal_status_events (meal_id, status, created_at) VALUES (meal, 'preparing', (d - 2 + time '12:20') at time zone 'Asia/Kolkata');
  SELECT count(*) INTO c FROM mymeal._visit_timing(d - 3) v WHERE v.household_id = home AND v.on_time;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL the late limit is not used'; END IF; n := n + 1;

  t := pg_temp.run(boss, 'select mymeal.admin_save_prices(''[{"kind":"monthly","pricePaise":null,"active":true}]'', 10)::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL on without a price %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_save_prices(''[{"kind":"monthly","pricePaise":150000,"active":true}]'', 10)::text');
  SELECT count(*) INTO c FROM mymeal.plan_prices p, mymeal.billing_settings b
    WHERE p.kind = 'monthly' AND p.price_paise = 150000 AND p.active AND b.trial_days = 10 AND NOT b.enforce_access;
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL prices %', t; END IF; n := n + 1;

  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss AND action IN ('settings_area_added', 'settings_saved', 'settings_prices_saved');
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL audit %', c; END IF; n := n + 1;

  INSERT INTO mymeal.data_requests (household_id, kind, requested_by) VALUES (home, 'export', cust);
  j := pg_temp.run(boss, 'select mymeal.admin_settings()::text')::jsonb;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(j->'requests') x WHERE x->>'home' = 'TEST home' AND x->>'kind' = 'export') THEN
    RAISE EXCEPTION 'FAIL requests %', j->'requests'; END IF; n := n + 1;
  IF j->'consent'->'accepted' IS NULL OR j->'consent'->'people' IS NULL THEN RAISE EXCEPTION 'FAIL consent %', j->'consent'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

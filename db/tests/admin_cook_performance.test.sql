-- Spec 018 part A (AC-ADX-01, 02, 04). Needs migrations 0001..0051. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; me jsonb; home uuid; plan uuid; booking uuid; meal uuid; d date := (now() at time zone 'Asia/Kolkata')::date;
  ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, sup, cust, cook]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN ops THEN 'operations' ELSE 'support' END WHERE id IN (ops, sup);
  UPDATE mymeal.users SET role = 'cook', full_name = 'TEST cook' WHERE id = cook;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'TEST area', 'approved');
  INSERT INTO mymeal.households (owner_id, name) VALUES (cust, 'TEST home') RETURNING id INTO home;
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (home, d - 6, d + 1, 'confirmed', 't', 't') RETURNING id INTO plan;
  INSERT INTO mymeal.assignments (household_id, plan_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (home, plan, cook, 'active', d - 6, '{lunch}', '12:00', '13:00') RETURNING id INTO booking;

  -- marked served (the home confirmed it) with no Start and no cook log: it happened, its time is unknown
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, status, engine_version, prompt_version) VALUES (plan, d - 6, 'lunch', 'served', 't', 't');
  -- started in time, started late, never started, skipped, logged without pressing Start
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 5, 'lunch', 't', 't') RETURNING id INTO meal;
  INSERT INTO mymeal.meal_status_events (meal_id, status, created_at) VALUES (meal, 'preparing', (d - 5 + time '12:10') at time zone 'Asia/Kolkata');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 4, 'lunch', 't', 't') RETURNING id INTO meal;
  INSERT INTO mymeal.meal_status_events (meal_id, status, created_at) VALUES (meal, 'preparing', (d - 4 + time '12:40') at time zone 'Asia/Kolkata');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 3, 'lunch', 't', 't');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, status, skip_reason, engine_version, prompt_version) VALUES (plan, d - 2, 'lunch', 'skipped', 'skipped', 't', 't');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 1, 'lunch', 't', 't') RETURNING id INTO meal;
  INSERT INTO mymeal.visit_logs (client_id, meal_id, household_id, cook_id, log) VALUES (gen_random_uuid(), meal, home, cook, '{}');
  -- today is not judged yet
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d, 'lunch', 't', 't');
  INSERT INTO mymeal.complaints (household_id, cook_id, type, priority) VALUES (home, cook, 'allergy_safety', 'safety');

  t := pg_temp.run(sup, 'select mymeal.admin_cook_performance()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support read performance %', t; END IF; n := n + 1;
  t := pg_temp.run(cook, 'select mymeal.admin_cook_performance()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL a cook read performance %', t; END IF; n := n + 1;

  j := pg_temp.run(ops, 'select mymeal.admin_cook_performance()::text')::jsonb;
  SELECT x INTO me FROM jsonb_array_elements(j) x WHERE x->>'cookId' = cook::text;
  IF me IS NULL THEN RAISE EXCEPTION 'FAIL cook missing %', j; END IF; n := n + 1;
  IF (me->>'due')::int <> 3 OR (me->>'onTime')::int <> 1 OR (me->>'late')::int <> 2 THEN RAISE EXCEPTION 'FAIL on time %', me; END IF; n := n + 1;
  IF (me->>'issues')::int <> 1 OR (me->>'safetyOpen')::int <> 1 OR me->'kinds' <> '{"allergy_safety": 1}'::jsonb THEN RAISE EXCEPTION 'FAIL issues %', me; END IF; n := n + 1;
  IF (me->>'asked')::int <> 1 OR (me->>'declined')::int <> 0 THEN RAISE EXCEPTION 'FAIL requests %', me; END IF; n := n + 1;
  IF me::text ~ 'TEST home' THEN RAISE EXCEPTION 'FAIL a home is named %', me; END IF; n := n + 1;

  t := pg_temp.run(sup, format('select mymeal.admin_send_cook_note(%L, ''tips'')::text', cook));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support messaged a cook %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_send_cook_note(%L, ''hello'')::text', cook));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL free wording %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_send_cook_note(%L, ''tips'')::text', cust));
  IF t NOT LIKE 'ERR P0002%' THEN RAISE EXCEPTION 'FAIL messaged a customer %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_send_cook_note(%L, ''warning'')::text', cook));
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cook AND message LIKE 'A warning from the MyMeal team%';
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL send %', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = ops AND action = 'cook_note_warning' AND subject_user_id = cook;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL send not logged'; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_send_cook_note(%L, ''warning'')::text', cook));
  IF t NOT LIKE 'ERR 23505%' THEN RAISE EXCEPTION 'FAIL sent twice %', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

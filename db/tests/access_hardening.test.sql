-- Migration 0093: what an ended cook and a customer can no longer do. Rolls back.
DO $t$
DECLARE
  n int := 0; t text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); a uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test'), (ck, ck || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'), (ck,'cook','Cook') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'MOCK home','Baner');
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (a, h, ck, 'requested', ARRAY['lunch'], today - 30, '08:00', '09:00');
  UPDATE mymeal.assignments SET status = 'accepted' WHERE id = a;

  t := pg_temp.run(ck, 'select mymeal.cook_jobs()::text');
  IF t NOT LIKE '%MOCK home%' THEN RAISE EXCEPTION 'FAIL a running job should name the home (%)', t; END IF; n := n + 1;
  UPDATE mymeal.assignments SET status = 'active' WHERE id = a;
  UPDATE mymeal.assignments SET status = 'completed', end_date = today - 1 WHERE id = a;
  t := pg_temp.run(ck, 'select mymeal.cook_jobs()::text');
  IF t LIKE '%MOCK home%' OR t NOT LIKE '%"avoid": []%' THEN RAISE EXCEPTION 'FAIL a finished job still shows the home (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('update mymeal.households set service_from = %L where id = %L returning 1::text', '1999-01-01', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer wrote their home row (%)', t; END IF; n := n + 1;
  INSERT INTO mymeal.household_preferences (household_id) VALUES (h) ON CONFLICT DO NOTHING;
  t := pg_temp.run(cust, format('update mymeal.household_preferences set planner_notes = %L where household_id = %L returning 1::text', 'x', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer wrote staff notes (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('insert into mymeal.cook_profiles (user_id, background_recorded) values (%L, true) returning 1::text', ck));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a cook created their own profile (%)', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % checks', n;
END $t$;

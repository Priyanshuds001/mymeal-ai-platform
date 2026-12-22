-- Spec 024: a "Start" that arrives late. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; bad text := ''; t text; d date := mymeal.india_today();
  cu uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); h uuid := gen_random_uuid();
  p uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  yesterday_noon timestamptz := ((mymeal.india_today() - 1) + time '11:30') at time zone 'Asia/Kolkata';
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'none'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cu, ck, boss]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = 'MOCK cook' WHERE id = ck;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck, 'MOCK', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cu, 'MOCK home', 'MOCK');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'MOCK Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d - 3, d + 3, 'in_progress', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version, checked_at) VALUES
    (m1, pl, d - 1, 'lunch', 'e', 'p', clock_timestamp()), (m2, pl, d - 3, 'lunch', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1, p, 1), (m2, p, 1);
  PERFORM pg_temp.run(boss, format('select mymeal.assign_home(%L, %L::jsonb, %L::date, null, %L, %L)::text', h, '[{"meal":"lunch","visitStart":"11:00","visitEnd":"12:00"}]', d, ck, 'MOCK override'));
  UPDATE mymeal.assignments SET start_date = d - 5, status = 'accepted' WHERE household_id = h;

  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L)', m1));
  IF t LIKE 'ERR%' THEN n := n + 1; ELSE bad := bad || ' [yesterday started as of now ' || t || ']'; END IF;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L, %L)', m2, now() - interval '3 days'));
  IF t LIKE '%too long ago%' THEN n := n + 1; ELSE bad := bad || ' [old ' || t || ']'; END IF;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L, %L)', m1, now() + interval '1 hour'));
  IF t LIKE 'ERR 23514%' THEN n := n + 1; ELSE bad := bad || ' [future ' || t || ']'; END IF;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = pl;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L, %L)', m1, yesterday_noon));
  IF t LIKE '%on hold%' THEN n := n + 1; ELSE bad := bad || ' [held ' || t || ']'; END IF;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = pl;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L, %L)', m1, yesterday_noon));
  IF t = 'preparing' THEN n := n + 1; ELSE bad := bad || ' [late arrival ' || t || ']'; END IF;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L, %L)', m1, yesterday_noon));
  IF t = 'preparing' AND (SELECT count(*) FROM mymeal.meal_status_events WHERE meal_id = m1 AND status = 'preparing') = 1
    THEN n := n + 1; ELSE bad := bad || ' [sent twice ' || t || ']'; END IF;
  IF NOT has_function_privilege('anon', 'mymeal.cook_start_meal(uuid,timestamptz)', 'execute') THEN n := n + 1; ELSE bad := bad || ' [anon]'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED (% passed):%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

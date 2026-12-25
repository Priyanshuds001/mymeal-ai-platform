-- 0127: the last gaps before launch. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; c int; t text; k text; d date := mymeal.india_today(); a uuid; b uuid; v uuid; s uuid; del uuid; files text[];
  boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); ck3 uuid := gen_random_uuid(); ck4 uuid := gen_random_uuid();
  o1 uuid := gen_random_uuid(); o2 uuid := gen_random_uuid(); h1 uuid := gen_random_uuid(); h2 uuid := gen_random_uuid(); p1 uuid := gen_random_uuid(); m uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ck, ck2, ck3, ck4, o1, o2]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id IN (ck, ck2, ck3, ck4);
  INSERT INTO mymeal.cook_profiles (user_id, verification_status, background_recorded) SELECT x, 'approved', true FROM unnest(ARRAY[ck, ck2, ck3, ck4]) x;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, o1, 'MOCK 1'), (h2, o2, 'MOCK 2');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1, h1, 'A', 'self', true);

  -- ===== 1. direct writes are closed, for staff as well; what a page still saves itself works =====
  FOREACH k IN ARRAY ARRAY['assignments', 'meals', 'meal_status_events', 'dietitian_reviews', 'nutrition_targets', 'cook_profiles', 'availability'] LOOP
    IF has_table_privilege('authenticated', 'mymeal.' || k, 'insert') OR has_table_privilege('authenticated', 'mymeal.' || k, 'update') OR has_table_privilege('authenticated', 'mymeal.' || k, 'delete') THEN RAISE EXCEPTION 'FAIL % can be written directly', k; END IF; n := n + 1;
    IF NOT has_table_privilege('service_role', 'mymeal.' || k, 'insert') THEN RAISE EXCEPTION 'FAIL the server cannot write %', k; END IF; n := n + 1;
  END LOOP;
  t := pg_temp.run(boss, format('with u as (update mymeal.cook_profiles set area = ''Baner'', special_dishes = ''{Dosa}'' where user_id = %L returning 1) select count(*)::text from u', ck));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL the cook page cannot save (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('update mymeal.cook_profiles set suspended = true where user_id = %L returning ''done''', ck));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL a cook was suspended without the audit log (%)', t; END IF; n := n + 1;
  t := pg_temp.run(o1, format('update mymeal.health_profiles set name = ''Asha'' where id = %L returning ''done''', p1));
  IF t <> 'done' THEN RAISE EXCEPTION 'FAIL a customer cannot rename a member (%)', t; END IF; n := n + 1;

  -- ===== 3. diet answers: the home only =====
  IF (SELECT qual FROM pg_policies WHERE tablename = 'diet_answers' AND policyname = 'diet_answers_select') ILIKE '%admin%' THEN RAISE EXCEPTION 'FAIL staff read diet answers directly'; END IF; n := n + 1;

  -- ===== 4. covers count =====
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (h1, ck, 'accepted', '{lunch}', d - 3, '11:00', '12:00') RETURNING id INTO a;
  INSERT INTO mymeal.assignments (household_id, status, meals, start_date, visit_start, visit_end) VALUES (h2, 'needs_assignment', '{lunch}', d + 1, '11:30', '12:30') RETURNING id INTO b;
  t := pg_temp.run(boss, format('select mymeal.change_for_day(%L, %L, %L)::text', a, d + 2, ck2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL setup cover (%)', t; END IF;
  t := pg_temp.run(boss, format('select mymeal.assign_cook(%L, %L)::text', b, ck2));
  IF t NOT LIKE '%clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL a cook covering that hour was booked with no warning (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.assign_cook(%L, %L)::text', b, ck3));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL a free cook was refused (%)', t; END IF; n := n + 1;
  -- ck3 is asked, then is given a cover at the same hour by hand: saying yes must not double-book them
  INSERT INTO mymeal.assignment_overrides (assignment_id, day, cook_id, created_by) VALUES (a, d + 3, ck3, boss);
  t := pg_temp.run(ck3, format('select mymeal.respond_assignment(%L, true, null)::text', b));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL a cook said yes over a cover day (%)', t; END IF; n := n + 1;
  DELETE FROM mymeal.assignment_overrides WHERE assignment_id = a AND day = d + 3;
  t := pg_temp.run(ck3, format('select mymeal.respond_assignment(%L, true, null)::text', b));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL a free cook could not say yes (%)', t; END IF; n := n + 1;

  -- a cook leaves: the replacement must be free, cover days stay booked, and days they covered go back
  INSERT INTO mymeal.assignment_overrides (assignment_id, day, cook_id, created_by) VALUES (b, d + 5, ck, boss);
  t := pg_temp.run(boss, format('select mymeal.delete_cook(%L, %L::jsonb)::text', ck, json_build_object(a, ck3)::text));
  IF t NOT LIKE '%that cook already has a home at that time%' THEN RAISE EXCEPTION 'FAIL a busy cook took over (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.delete_cook(%L, %L::jsonb)::text', ck, json_build_object(a, ck4)::text));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL the cook could not be removed (%)', t; END IF; n := n + 1;
  SELECT id INTO v FROM mymeal.assignments WHERE household_id = h1 AND cook_id = ck4 AND status = 'requested';
  IF NOT EXISTS (SELECT 1 FROM mymeal.assignment_overrides WHERE assignment_id = v AND day = d + 2 AND cook_id = ck2) THEN RAISE EXCEPTION 'FAIL a booked cover day was lost'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.assignment_overrides WHERE cook_id = ck AND day >= d) THEN RAISE EXCEPTION 'FAIL a removed cook still covers a day'; END IF; n := n + 1;

  -- ===== 7. a plan the daily job cannot end is written down, and the others still end =====
  INSERT INTO mymeal.subscriptions (household_id, status, is_trial, trial_ends_on, period_ends_on) VALUES (h1, 'active', true, d - 3, d - 3) RETURNING id INTO s;
  INSERT INTO mymeal.subscriptions (household_id, status, is_trial, trial_ends_on, period_ends_on) VALUES (h2, 'active', true, d - 3, d - 3);
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 100, true) ON CONFLICT (kind) DO UPDATE SET price_paise = 100, active = true;
  EXECUTE format('CREATE FUNCTION pg_temp.stop() RETURNS trigger LANGUAGE plpgsql AS $x$ BEGIN IF new.id = %L THEN RAISE EXCEPTION ''stuck''; END IF; RETURN new; END $x$', s);
  CREATE TRIGGER zz_stop BEFORE UPDATE ON mymeal.subscriptions FOR EACH ROW EXECUTE FUNCTION pg_temp.stop();
  PERFORM mymeal.daily_billing();
  DROP TRIGGER zz_stop ON mymeal.subscriptions;
  IF NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE action = 'subscription_end_failed' AND subject_household_id = h1 AND reason = 'stuck') THEN RAISE EXCEPTION 'FAIL the failure was not written down'; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.subscriptions WHERE household_id = h2) <> 'expired' THEN RAISE EXCEPTION 'FAIL one stuck plan stopped the others'; END IF; n := n + 1;

  -- ===== 8. the profile photo is on the list to remove =====
  INSERT INTO storage.buckets (id, name) VALUES ('avatars', 'avatars') ON CONFLICT DO NOTHING;
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('avatars', o1 || '/avatar', o1), ('avatars', o2 || '/avatar', o2);
  t := pg_temp.run(o1, format('select mymeal.request_delete(%L)::text', h1));
  SELECT id INTO del FROM mymeal.data_requests WHERE household_id = h1 AND kind = 'delete' AND status = 'requested';
  UPDATE mymeal.data_requests SET run_after = d WHERE id = del;
  t := pg_temp.run(boss, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t LIKE 'ERR%' OR t NOT LIKE '%avatars:' || o1 || '/avatar%' OR t LIKE '%' || o2 || '%' THEN RAISE EXCEPTION 'FAIL the photo to remove (%)', t; END IF; n := n + 1;

  -- ===== 9. every link between tables has an index =====
  SELECT count(*) INTO c FROM pg_constraint x WHERE x.contype = 'f' AND x.connamespace = 'mymeal'::regnamespace
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = x.conrelid AND i.indpred IS NULL AND (i.indkey::int2[])[0:cardinality(x.conkey) - 1] @> x.conkey);
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL % links have no index', c; END IF; n := n + 1;

  -- ===== 10. staff see the ticket number the customer was given =====
  INSERT INTO mymeal.complaints (household_id, type, detail) VALUES (h2, 'food_quality', 'MOCK') RETURNING ticket_no INTO c;
  t := pg_temp.run(boss, 'select mymeal.admin_queue()::text');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(t::jsonb -> 'complaints') x WHERE x ->> 'householdId' = h2::text AND (x ->> 'ticketNo')::int = c) THEN RAISE EXCEPTION 'FAIL no ticket number (%)', t; END IF; n := n + 1;

  -- ===== 11. a week that is running out asks the family for the next one, once a day =====
  DELETE FROM mymeal.subscriptions WHERE household_id IN (h1, h2);
  UPDATE mymeal.data_requests SET status = 'cancelled' WHERE household_id = h1 AND kind = 'delete' AND status = 'requested';
  DELETE FROM mymeal.meal_plans WHERE household_id = h2;
  DELETE FROM mymeal.notifications WHERE user_id = o2;
  SET LOCAL session_replication_role = replica;
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (h2, d - 4, d + 2, 'confirmed', 't', 't') RETURNING id INTO v;
  PERFORM mymeal.remind_next_week();
  IF EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = o2) THEN RAISE EXCEPTION 'FAIL told too early'; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET start_date = d - 5, end_date = d + 1 WHERE id = v;
  PERFORM mymeal.remind_next_week(); PERFORM mymeal.remind_next_week();
  SELECT count(*), max(message) INTO c, t FROM mymeal.notifications WHERE user_id = o2 AND target = 'plan';
  IF c <> 1 OR t <> 'Your week ends tomorrow. Make your next week so your cook can keep coming.' THEN RAISE EXCEPTION 'FAIL the reminder (%, %)', c, t; END IF; n := n + 1;
  -- a next week that waits is to be confirmed; one a dietitian checks, or one already agreed, is not mentioned
  DELETE FROM mymeal.notifications WHERE user_id = o2;
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (h2, d + 2, d + 8, 'validated', 't', 't') RETURNING id INTO b;
  PERFORM mymeal.remind_next_week();
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = o2 AND message LIKE '%Your next week is ready: confirm it%') THEN RAISE EXCEPTION 'FAIL not asked to confirm'; END IF; n := n + 1;
  FOREACH k IN ARRAY ARRAY['pending_dietitian_review', 'confirmed'] LOOP
    DELETE FROM mymeal.notifications WHERE user_id = o2;
    UPDATE mymeal.meal_plans SET status = k WHERE id = b;
    PERFORM mymeal.remind_next_week();
    IF EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = o2) THEN RAISE EXCEPTION 'FAIL reminded while the next week is %', k; END IF; n := n + 1;
  END LOOP;
  -- a home that chose a last date, or stopped its plan, is left alone
  DELETE FROM mymeal.meal_plans WHERE id = b;
  UPDATE mymeal.households SET service_until = d + 1 WHERE id = h2;
  PERFORM mymeal.remind_next_week();
  UPDATE mymeal.households SET service_until = NULL WHERE id = h2;
  INSERT INTO mymeal.subscriptions (household_id, status, is_trial) VALUES (h2, 'cancelled', true);
  PERFORM mymeal.remind_next_week();
  IF EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = o2) THEN RAISE EXCEPTION 'FAIL a home that stops was reminded'; END IF; n := n + 1;
  IF has_function_privilege('authenticated', 'mymeal.remind_next_week()', 'execute') THEN RAISE EXCEPTION 'FAIL anyone can send reminders'; END IF; n := n + 1;
  SET LOCAL session_replication_role = origin;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

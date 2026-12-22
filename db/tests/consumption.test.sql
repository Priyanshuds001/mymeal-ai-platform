-- Spec 009 part A: AC-EAT-01, 02, 06, 07, 08, 10, 11 against the database. Needs migrations 0001..0023.
-- One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;  c int;  t text;  r text;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();  ck1 uuid := gen_random_uuid();  ops uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     pc uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();     mserved uuid := gen_random_uuid(); mnew uuid := gen_random_uuid(); mold uuid := gen_random_uuid();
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
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, ck1, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(ck1,'cook',NULL,'Sunita'),(ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, documents, background_recorded) VALUES (ck1,'Baner','approved','[]',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true),(pc,h1,'Aarav','child',false),(p2,h2,'Meera','self',true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (h1, ck1, 'active', today, '{lunch}', '12:00', '13:00');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version)
    VALUES (pl, h1, today - 3, today + 3, 'in_progress', false, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (mserved, pl, today, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mnew,    pl, today, 'dinner', 1, 'e1', 'p1', clock_timestamp()),
    (mold,    pl, today - 3, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (mserved, p1, 1), (mserved, pc, 1), (mnew, p1, 1), (mold, p1, 1);
  UPDATE mymeal.meals SET status = 'served' WHERE id IN (mserved, mold);
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id, created_at) VALUES (mserved, 'served', ck1, now() - interval '1 hour'), (mold, 'served', ck1, now() - interval '3 days');

  -- ===== AC-EAT-01 only a served meal =====
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 400, 20, 50, 10)', mnew, p1, 'full'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-EAT-01 a meal that is not served was confirmed (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 400, 20, 50, 10)', mserved, p1, 'full'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-EAT-01 a served meal was refused (%)', t; END IF;  n := n + 1;

  -- ===== AC-EAT-07 only the owner, only an eater, only valid outcomes and figures =====
  t := pg_temp.as_user(cust2, format('select mymeal.confirm_meal(%L, %L, %L, 400, 20, 50, 10)', mserved, p1, 'full'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-07 another household confirmed this meal (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 400, 20, 50, 10)', mnew, pc, 'full'));
  IF t = 'ok' THEN RAISE EXCEPTION 'FAIL AC-EAT-07 confirmed for a person who does not eat it'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L)', mserved, p1, 'unconfirmed'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-EAT-03 a customer wrote an unconfirmed row (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 99999, 20, 50, 10)', mserved, p1, 'full'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-EAT-08 absurd figures were stored (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.consumption_logs (meal_id, profile_id, outcome, source, kcal) values (%L, %L, %L, %L, 5)', mserved, p1, 'full', 'verified'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-07 a customer wrote a log row directly (%)', t; END IF;  n := n + 1;

  -- ===== AC-EAT-06 newest wins, history stays, window closes after 48 hours =====
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 200, 10, 25, 5)', mserved, p1, 'partial'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-EAT-06 a change was refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.consumption_logs WHERE meal_id = mserved AND profile_id = p1;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-EAT-06 history was not kept (%)', c; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select outcome from mymeal.consumption_logs where meal_id = %L and profile_id = %L order by logged_at desc limit 1', mserved, p1));
  IF r <> 'partial' THEN RAISE EXCEPTION 'FAIL AC-EAT-06 newest row is not the change (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L, 400, 20, 50, 10)', mold, p1, 'full'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-EAT-06 a change after 48 hours was accepted (%)', t; END IF;  n := n + 1;
  BEGIN
    UPDATE mymeal.consumption_logs SET kcal = 1 WHERE meal_id = mserved;
    RAISE EXCEPTION 'FAIL AC-EAT-06 a log row was rewritten';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF; n := n + 1; END;
  t := pg_temp.as_user(cust1, format('select mymeal.confirm_meal(%L, %L, %L)', mserved, pc, 'skipped'));
  SELECT count(*) INTO c FROM mymeal.consumption_logs WHERE meal_id = mserved AND profile_id = pc AND outcome = 'skipped' AND kcal = 0;
  IF t <> 'ok' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-08 skipped did not store zeros (% %)', t, c; END IF;  n := n + 1;

  -- ===== reading: only the owner sees these rows =====
  r := pg_temp.val_as(cust2, 'select count(*)::text from mymeal.consumption_logs');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-EAT-07 another household read confirmations (%)', r; END IF;  n := n + 1;

  -- ===== AC-EAT-09, 10 rating: one per meal, editable, only once served =====
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 4, %L, %L, %L)', mnew, 'just_right', '{on_time}', 'Nice'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-EAT-09 rated a meal that is not served (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 6, %L, %L, %L)', mserved, 'just_right', '{on_time}', 'Nice'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-EAT-09 six stars accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 4, %L, %L, %L)', mserved, 'just_right', '{on_time}', 'Tasty dal'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-EAT-09 a rating was refused (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 5, %L, %L, %L)', mserved, 'too_much', '{on_time,clean_kitchen}', 'Tasty dal, too much'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-EAT-10 an edit was refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meal_ratings WHERE meal_id = mserved AND taste = 5 AND cook_id = ck1;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-10 expected one edited rating against the cook (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.rate_meal(%L, 5, %L, %L, %L)', mserved, 'just_right', '{}', 'x'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-10 another household rated this meal (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.meal_ratings (meal_id, household_id, taste, quantity) values (%L, %L, 5, %L)', mold, h1, 'just_right'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-10 a customer wrote a rating directly (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.meal_ratings');
  IF r <> '1' THEN RAISE EXCEPTION 'FAIL AC-EAT-10 the owner cannot read their rating (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(ck1, 'select count(*)::text from mymeal.meal_ratings');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-EAT-11 the cook can read ratings (%)', r; END IF;  n := n + 1;

  -- ===== AC-EAT-11 an allergy report opens a safety complaint =====
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND type = 'allergy_safety';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-EAT-11 a complaint exists before any allergy comment'; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.rate_meal(%L, 1, %L, %L, %L)::text', mserved, 'just_right', '{}', 'My son had a rash after lunch'));
  IF r <> 'true' THEN RAISE EXCEPTION 'FAIL AC-EAT-11 a reaction comment was not flagged (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND type = 'allergy_safety' AND priority = 'safety' AND cook_id = ck1 AND due_at < now() + interval '2 hours';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-11 no safety complaint was opened (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND type = 'allergy_safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-11 the reaction is missing from the safety log (%)', c; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.rate_meal(%L, 5, %L, %L, %L)::text', mserved, 'just_right', '{}', 'Brilliant and skillful'));
  IF r <> 'false' THEN RAISE EXCEPTION 'FAIL AC-EAT-11 an ordinary comment was flagged (%)', r; END IF;  n := n + 1;


  -- 0023: a customer cannot serve a meal themselves, the cook can, and the time is the database's
  t := pg_temp.as_user(cust1, format('insert into mymeal.meal_status_events (meal_id, status, actor_id) values (%L, %L, %L)', mnew, 'served', cust1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-01 a customer recorded a served event (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('insert into mymeal.meal_status_events (meal_id, status, actor_id) values (%L, %L, %L)', mnew, 'served', cust2));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-01 another household recorded a served event (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ck1, format('insert into mymeal.meal_status_events (meal_id, status, actor_id, created_at) values (%L, %L, %L, now() - interval ''10 days'')', mnew, 'served', ck1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-EAT-01 the cook wrote a served event directly (%)', t; END IF;  n := n + 1;   -- 0067: through the cook functions only
  -- whoever writes it, the database sets the time
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id, created_at) VALUES (mnew, 'served', ck1, now() - interval '10 days');
  SELECT count(*) INTO c FROM mymeal.meal_status_events WHERE meal_id = mnew AND status = 'served' AND created_at > now() - interval '1 minute';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-06 the event time was chosen by the caller (%)', c; END IF;  n := n + 1;

  -- 0023: re-sending the same reaction comment does not open a second complaint
  r := pg_temp.val_as(cust1, format('select mymeal.rate_meal(%L, 1, %L, %L, %L)::text', mserved, 'just_right', '{}', 'My son had a rash after lunch'));
  r := pg_temp.val_as(cust1, format('select mymeal.rate_meal(%L, 1, %L, %L, %L)::text', mserved, 'just_right', '{}', 'My son had a rash after lunch'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND type = 'allergy_safety' AND detail = 'My son had a rash after lunch';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-EAT-11 duplicate safety complaints (%)', c; END IF;  n := n + 1;

  -- 0023: removing a person who has logs still works (cascade), a direct delete does not
  BEGIN
    DELETE FROM mymeal.consumption_logs WHERE meal_id = mserved;
    RAISE EXCEPTION 'FAIL AC-EAT-06 a log row was deleted directly';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF; n := n + 1; END;
  DELETE FROM mymeal.health_profiles WHERE id = pc;
  SELECT count(*) INTO c FROM mymeal.consumption_logs WHERE profile_id = pc;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL removing a person left their logs (%)', c; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

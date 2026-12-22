-- AC-SUB-16: a subscription pause stops cooking, and resume restarts it. Needs migrations 0001..0060. Rolls back: ends by raising PASSED.
-- Meals sit two or more days ahead so the 6 pm cut-off cannot change the result.
DO $t$
DECLARE
  n int := 0; t text; today date := mymeal.india_today(); dp uuid; a uuid := gen_random_uuid();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  s uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid(); m4 uuid := gen_random_uuid(); m5 uuid := gen_random_uuid();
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
  -- meals in the order given: S scheduled, P skipped by a pause, K skipped by the customer
  CREATE FUNCTION pg_temp.state(ids uuid[]) RETURNS text LANGUAGE sql AS $f$
    select string_agg(coalesce(case when m.status = 'scheduled' then 'S' when m.skip_reason = 'paused' then 'P' when m.status = 'skipped' then 'K' else m.status end, '-'), '' order by x.ord)
    from unnest(ids) with ordinality x(id, ord) left join mymeal.meals m on m.id = x.id
  $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'),(ck,'cook','Sunita') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h,cust,'MOCK home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p,h,'A','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p,'given','1',cust);
  INSERT INTO mymeal.subscriptions (id, household_id, status, is_trial, trial_ends_on, period_ends_on) VALUES (s, h, 'active', true, today + 7, today + 7);
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (a, h, ck, 'active', ARRAY['breakfast','lunch'], today, '00:00', '23:59');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version, checked_at) VALUES
    (m1, pl, today, 'breakfast', 'e', 'p', clock_timestamp()), (m2, pl, today + 2, 'breakfast', 'e', 'p', clock_timestamp()),
    (m3, pl, today + 2, 'lunch', 'e', 'p', clock_timestamp()), (m4, pl, today + 3, 'breakfast', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1,p,1),(m2,p,1),(m3,p,1),(m4,p,1);
  UPDATE mymeal.meals SET status = 'skipped', skip_reason = 'skipped' WHERE id = m3;

  t := pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, today + 3, today + 3));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL day pause (%)', t; END IF;
  SELECT id INTO dp FROM mymeal.service_pauses WHERE household_id = h;

  t := pg_temp.run(cust, format('select mymeal.pause_subscription(%L)::text', s));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL pause (%)', t; END IF;
  -- today is past its cut-off and stays
  t := pg_temp.state(ARRAY[m1,m2,m3,m4]);
  IF t <> 'SPKP' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 meals not stopped (%)', t; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = ck AND message LIKE 'Service is paused%') THEN RAISE EXCEPTION 'FAIL the cook was not told'; END IF; n := n + 1;

  -- a meal planned during the pause starts paused
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version, checked_at) VALUES (m5, pl, today + 4, 'breakfast', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m5,p,1);
  t := pg_temp.state(ARRAY[m5]);
  IF t <> 'P' THEN RAISE EXCEPTION 'FAIL a new meal is not paused (%)', t; END IF; n := n + 1;

  -- ending a date pause cannot restart cooking while the subscription is paused
  t := pg_temp.run(cust, format('select mymeal.end_pause(%L)::text', dp));
  t := pg_temp.state(ARRAY[m4]);
  IF t <> 'P' THEN RAISE EXCEPTION 'FAIL end_pause restarted a paused plan (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.pause_service(%L, %L, %L)::text', h, today + 4, today + 4));

  t := pg_temp.run(cust, format('select mymeal.resume_subscription(%L)::text', s));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL resume (%)', t; END IF;
  -- the customer's own skip and the date pause still stand
  t := pg_temp.state(ARRAY[m1,m2,m3,m4,m5]);
  IF t <> 'SSKSP' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 resume (%)', t; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = ck AND message LIKE 'Service resumed%') THEN RAISE EXCEPTION 'FAIL the cook was not told of the resume'; END IF; n := n + 1;

  -- an admin pause parks the assignment; the customer's resume brings it back
  UPDATE mymeal.subscriptions SET status = 'paused', paused_from = today WHERE id = s;
  UPDATE mymeal.assignments SET status = 'paused' WHERE id = a;
  t := pg_temp.run(cust, format('select mymeal.resume_subscription(%L)::text', s));
  SELECT status INTO t FROM mymeal.assignments WHERE id = a;
  IF t <> 'active' THEN RAISE EXCEPTION 'FAIL the cook stayed paused after resume (%)', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

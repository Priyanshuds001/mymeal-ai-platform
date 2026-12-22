-- Spec 017 part B (AC-ADS-04 to 09, AC-ADM-17). Needs migrations 0049 and 0001..0048. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb;
  ops uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid();
  ap uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); hh uuid := gen_random_uuid(); asg uuid := gen_random_uuid();
  lv uuid := gen_random_uuid(); rq uuid := gen_random_uuid(); f uuid := gen_random_uuid(); mon date;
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
  mon := date_trunc('week', mymeal.india_today())::date;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, boss, ck, ck2, ap, cust]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN ops THEN 'operations' ELSE 'super_admin' END WHERE id IN (ops, boss);
  UPDATE mymeal.users SET role = 'cook', full_name = CASE id WHEN ck THEN 'TEST cook' ELSE 'TEST spare' END WHERE id IN (ck, ck2);
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck, 'approved'), (ck2, 'approved');
  INSERT INTO mymeal.cook_profiles (user_id, verification_status, application) VALUES (ap, 'submitted', '{"name":"TEST applicant"}');
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (hh, cust, 'TEST home');
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end)
    VALUES (asg, hh, ck, 'active', '{lunch}', mymeal.india_today(), '11:00', '12:00');
  INSERT INTO mymeal.cook_leave (id, cook_id, day, reason) VALUES (lv, ck, mymeal.india_today() + 2, 'Family');
  INSERT INTO mymeal.change_requests (id, household_id, requested_by, reason) VALUES (rq, hh, cust, 'TEST reason');
  INSERT INTO mymeal.cook_files (id, cook_id, kind, path) VALUES (f, ap, 'photo_id', ap || '/photo_id/t.jpg');

  t := pg_temp.run(ck, 'select mymeal.admin_leave()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL cook read leave %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.cover_cook_leave(%L, %L, %L)::text', lv, asg, ck2));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL covered before approval %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.decide_cook_leave(%L, true)::text', lv));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL approve leave %', t; END IF; n := n + 1;
  j := pg_temp.run(ops, 'select mymeal.admin_leave()::text')::jsonb;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'id' = lv::text AND jsonb_array_length(e->'visits') = 1 AND e->'visits'->0->>'coveredBy' IS NULL) THEN RAISE EXCEPTION 'FAIL visit listed %', j; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.cover_cook_leave(%L, %L, %L)::text', lv, asg, ck2));
  SELECT count(*) INTO c FROM mymeal.cook_leave WHERE id = lv AND status = 'replacement_found';
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL replacement %', t; END IF; n := n + 1;

  t := pg_temp.run(ops, format('select mymeal.set_cook_pay_rate(10000, %L)::text', mymeal.india_today() + 1));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations set pay %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.record_week_payout(%L, %L)::text', ck, mon - 7));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations recorded pay %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.record_week_payout(%L, %L)::text', ck, mon));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL recorded an unfinished week %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.record_week_payout(%L, %L)::text', ck, mon - 7));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL recorded a week with no visits %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.record_cook_payout(%L, 1, %L, ''paid'')::text', ck, mon));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL typed amount still accepted %', t; END IF; n := n + 1;
  IF pg_temp.run(ops, format('select mymeal.admin_payouts(%L)::text', mon - 7)) LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL payouts read'; END IF; n := n + 1;

  j := pg_temp.run(ops, 'select mymeal.admin_applicants()::text')::jsonb;
  IF NOT j @> jsonb_build_array(jsonb_build_object('cookId', ap, 'name', 'TEST applicant')) THEN RAISE EXCEPTION 'FAIL applicant name %', j; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.admin_open_cook_file(%L)::text', f));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL customer opened a document %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_open_cook_file(%L)::text', f));
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = ops AND action = 'open_cook_document';
  IF t NOT LIKE '%t.jpg' OR c <> 1 THEN RAISE EXCEPTION 'FAIL open document % %', t, c; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.promote_cook_applicant(%L, ''TEST applicant'', ''4829'')::text', ap));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL promoted before approval %', t; END IF; n := n + 1;
  UPDATE mymeal.cook_profiles SET verification_status = 'documents_checked' WHERE user_id = ap;
  UPDATE mymeal.cook_profiles SET verification_status = 'background_check', background_recorded = true WHERE user_id = ap;
  UPDATE mymeal.cook_profiles SET verification_status = 'approved' WHERE user_id = ap;
  t := pg_temp.run(ops, format('select mymeal.promote_cook_applicant(%L, ''TEST applicant'', ''4829'')::text', ap));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations made an account %', t; END IF; n := n + 1;
  INSERT INTO mymeal.households (owner_id, name) VALUES (ap, 'TEST own home');
  t := pg_temp.run(boss, format('select mymeal.promote_cook_applicant(%L, ''TEST applicant'', ''4829'')::text', ap));
  IF t NOT LIKE 'ERR 23514 this account has a home%' THEN RAISE EXCEPTION 'FAIL home owner became a cook %', t; END IF; n := n + 1;
  DELETE FROM mymeal.households WHERE owner_id = ap;
  t := pg_temp.run(boss, format('select mymeal.promote_cook_applicant(%L, ''TEST applicant'', ''4829'')::text', ap));
  SELECT count(*) INTO c FROM mymeal.users WHERE id = ap AND role = 'cook';
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL promote %', t; END IF; n := n + 1;

  UPDATE auth.users SET email = NULL WHERE id = ap;
  j := pg_temp.run(ops, 'select mymeal.admin_applicants()::text')::jsonb;
  IF NOT j @> jsonb_build_array(jsonb_build_object('cookId', ap)) THEN RAISE EXCEPTION 'FAIL half-made account cannot be finished %', j; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.decide_change_request(%L, true, '''')::text', rq));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL decided without a reason %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.decide_change_request(%L, false, ''TEST no'')::text', rq));
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cust AND message LIKE '%declined%';
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL decline %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

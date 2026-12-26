-- Spec 018 part D (AC-ADX-15 to 18). Needs migrations 0001..0055. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb;
  boss uuid := gen_random_uuid(); quality uuid := gen_random_uuid(); cust uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, quality, cust]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN boss THEN 'super_admin' ELSE 'ai_quality' END WHERE id IN (boss, quality);

  t := pg_temp.run(quality, 'select mymeal.admin_ai_config()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL read %', t; END IF; n := n + 1;
  t := pg_temp.run(quality, 'select mymeal.admin_save_ai_config(false, 1200, 1500, 0.75, 0.5, 7)::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL save %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'update mymeal.ai_settings set block_allergens = false returning 1');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL the table is open %', t; END IF; n := n + 1;
  -- not even the database owner can turn a hard rule off
  BEGIN
    UPDATE mymeal.ai_settings SET block_allergens = false WHERE only_row;
    RAISE EXCEPTION 'FAIL allergen rule was turned off';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    UPDATE mymeal.ai_settings SET review_conditions = false WHERE only_row;
    RAISE EXCEPTION 'FAIL review rule was turned off';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;

  t := pg_temp.run(boss, 'select mymeal.admin_save_ai_config(true, 1100, 1500, 0.75, 0.5, 7)::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL looser calories %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_save_ai_config(true, 1200, 1500, 1.0, 0.5, 7)::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL looser pace %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_save_ai_config(true, 1200, 1500, 0.75, 0.75, 7)::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL looser review %', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_save_ai_config(false, 1300, 1600, 0.5, 0.25, 9)::text');
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL stricter save %', t; END IF; n := n + 1;
  j := pg_temp.run(cust, 'select mymeal.plan_limits()::text')::jsonb;
  IF j <> '{"generation": false, "minKcalFemale": 1300, "minKcalMale": 1600, "maxPace": 0.5, "reviewAbove": 0.25}'::jsonb THEN RAISE EXCEPTION 'FAIL limits %', j; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.billing_settings WHERE trial_days = 9 AND NOT enforce_access;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL trial days'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss AND action = 'ai_config_saved';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL audit %', c; END IF; n := n + 1;
  j := pg_temp.run(boss, 'select mymeal.admin_ai_config()::text')::jsonb;
  IF (j->>'trialDays')::int <> 9 OR j->'generation' <> 'false'::jsonb OR NOT j ? 'latest' THEN RAISE EXCEPTION 'FAIL config %', j; END IF; n := n + 1;

  -- MYAI-070: staff can see when the AI stops answering; 'ok' and 'end_turn' are answers
  IF j->'calls' IS DISTINCT FROM '{"total": 0, "failed": 0, "lastFailure": null}'::jsonb THEN RAISE EXCEPTION 'FAIL no calls yet %', j->'calls'; END IF; n := n + 1;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES ('00000000-0000-4000-8000-0000000070a1', cust, 'Home');
  INSERT INTO mymeal.model_usage (household_id, model, prompt_version, input_tokens, output_tokens, ms, outcome, created_at)
    SELECT '00000000-0000-4000-8000-0000000070a1', 'm', 'p', 0, 0, 1, x.o, now() - x.ago FROM (VALUES ('ok', interval '1 hour'), ('end_turn', interval '1 hour'), ('error', interval '2 hours'), ('timeout', interval '1 day'), ('error', interval '8 days')) x(o, ago);
  j := pg_temp.run(boss, 'select mymeal.admin_ai_config()::text')::jsonb -> 'calls';
  IF (j->>'total')::int <> 4 OR (j->>'failed')::int <> 2 OR j->>'lastFailure' IS NULL THEN RAISE EXCEPTION 'FAIL calls %', j; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

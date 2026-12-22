-- Spec 020 (AC-MOD-04, 10, 13, 14, 15). Needs migrations 0001..0062. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text;
  boss uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, diet, cust, other]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'MOCK home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'A', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cust);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, mymeal.india_today(), mymeal.india_today() + 6, 'draft', 'e', 'p');

  t := pg_temp.run(cust, format('select mymeal.model_access(%L, ''v1'')::text', h));
  IF t::jsonb <> '{"on": false, "consented": []}'::jsonb THEN RAISE EXCEPTION 'FAIL AC-MOD-15 not off by default (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, 'select mymeal.set_model_planner(true)::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer switched the model on (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.set_model_planner(true)::text');
  IF t LIKE 'ERR%' OR NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE actor_id = boss AND action = 'model_planner') THEN RAISE EXCEPTION 'FAIL AC-MOD-15 switch and audit (%)', t; END IF; n := n + 1;

  t := pg_temp.run(other, format('select mymeal.set_ai_consent(%L, true, ''v1'')::text', p));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a stranger consented (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('insert into mymeal.ai_consents (household_id, profile_id, action, version, recorded_by) values (%L, %L, ''given'', ''v1'', %L) returning 1::text', h, p, cust));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL consent written directly (%)', t; END IF; n := n + 1;
  PERFORM pg_temp.run(cust, format('select mymeal.set_ai_consent(%L, true, ''v1'')::text', p));
  t := pg_temp.run(cust, format('select mymeal.model_access(%L, ''v1'')::text', h));
  IF NOT (t::jsonb -> 'consented') ? p::text OR (t::jsonb ->> 'on') <> 'true' THEN RAISE EXCEPTION 'FAIL AC-MOD-04 consent (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.model_access(%L, ''v2'')::text', h));
  IF (t::jsonb -> 'consented') <> '[]'::jsonb THEN RAISE EXCEPTION 'FAIL new wording needs a new yes (%)', t; END IF; n := n + 1;
  PERFORM pg_temp.run(cust, format('select mymeal.set_ai_consent(%L, false, ''v1'')::text', p));
  t := pg_temp.run(cust, format('select mymeal.model_access(%L, ''v1'')::text', h));
  IF (t::jsonb -> 'consented') <> '[]'::jsonb OR NOT mymeal.has_consent(p) THEN RAISE EXCEPTION 'FAIL withdrawing AI consent (%)', t; END IF; n := n + 1;
  t := pg_temp.run(other, format('select mymeal.model_access(%L, ''v1'')::text', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a stranger read access (%)', t; END IF; n := n + 1;

  t := pg_temp.run(cust, format('select mymeal.take_model_call(%L)::text', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer took a call (%)', t; END IF; n := n + 1;
  UPDATE mymeal.ai_settings SET model_calls_per_day = 2 WHERE only_row;
  IF NOT (mymeal.take_model_call(h) AND mymeal.take_model_call(h)) OR mymeal.take_model_call(h) THEN RAISE EXCEPTION 'FAIL AC-MOD-14 daily limit'; END IF; n := n + 1;

  INSERT INTO mymeal.plan_ai_notes (plan_id, note) VALUES (pl, 'Check the breakfast carbohydrate');
  t := pg_temp.run(cust, 'select count(*)::text from mymeal.plan_ai_notes');
  IF t NOT IN ('0', 'ERR 42501') THEN RAISE EXCEPTION 'FAIL AC-MOD-10 the customer reads the notes (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select count(*)::text from mymeal.plan_ai_notes where plan_id = %L', pl));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL AC-MOD-10 the dietitian cannot read (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, 'select count(*)::text from mymeal.model_usage');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL usage is readable (%)', t; END IF; n := n + 1;

  -- the Privacy screen answers for the whole home at once; the admin screen reads the switch
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p2, h, 'B', 'son', false);
  t := pg_temp.run(other, format('select mymeal.set_household_ai_consent(%L, true, ''v1'')::text', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a stranger consented for a home (%)', t; END IF; n := n + 1;
  PERFORM pg_temp.run(cust, format('select mymeal.set_household_ai_consent(%L, true, ''v1'')::text', h));
  t := pg_temp.run(cust, format('select jsonb_array_length(mymeal.model_access(%L, ''v1'') -> ''consented'')::text', h));
  IF t <> '2' THEN RAISE EXCEPTION 'FAIL whole home consent (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_ai_config() ->> ''modelPlanner''');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL the screen cannot read the switch (%)', t; END IF; n := n + 1;
  PERFORM pg_temp.run(boss, 'select mymeal.set_model_planner(true)::text');
  IF (SELECT count(*) FROM mymeal.audit_log WHERE actor_id = boss AND action = 'model_planner') <> 1 THEN RAISE EXCEPTION 'FAIL an unchanged switch was audited'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

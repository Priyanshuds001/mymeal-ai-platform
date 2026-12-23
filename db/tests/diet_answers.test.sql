-- Migration 0094 (spec 030): diet answers are fixed choices, private to the home, exported and erased with the person. Rolls back.
DO $t$
DECLARE
  n int := 0; t text;
  cust uuid := gen_random_uuid(); other uuid := gen_random_uuid(); h uuid := gen_random_uuid(); h2 uuid := gen_random_uuid(); p uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test'), (other, other || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'), (other,'customer','Other') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h,cust,'MOCK home'), (h2,other,'MOCK other');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'Asha', 'self', true);

  t := pg_temp.run(cust, format('select mymeal.set_diet_answer(%L, %L, %L)::text', p, 'kidney_stage', 'stage_3'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL an owner cannot answer (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.set_diet_answer(%L, %L, %L)::text', p, 'dislikes', 'brinjal,okra'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL several dislikes refused (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.set_diet_answer(%L, %L, %L)::text', p, 'kidney_stage', 'my own words'));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL typed words accepted (%)', t; END IF; n := n + 1;
  t := pg_temp.run(other, format('select mymeal.set_diet_answer(%L, %L, %L)::text', p, 'appetite', 'small'));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL another home answered (%)', t; END IF; n := n + 1;
  t := pg_temp.run(other, 'select count(*)::text from mymeal.diet_answers');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL another home can read the answers (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('insert into mymeal.diet_answers (profile_id, household_id, question_id, answer) values (%L,%L,%L,%L) returning 1::text', p, h, 'appetite', 'x'));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a direct write was allowed (%)', t; END IF; n := n + 1;
  DELETE FROM mymeal.health_profiles WHERE id = p;
  IF EXISTS (SELECT 1 FROM mymeal.diet_answers WHERE profile_id = p) THEN RAISE EXCEPTION 'FAIL answers outlived the person'; END IF; n := n + 1;
  IF position('dietAnswers' in pg_get_functiondef('mymeal.export_my_data(uuid)'::regprocedure)) = 0 THEN RAISE EXCEPTION 'FAIL not in the export'; END IF; n := n + 1;

  UPDATE mymeal.ai_settings SET model_calls_per_day_all = 1;
  IF NOT mymeal.take_model_call(h) OR mymeal.take_model_call(h2) THEN RAISE EXCEPTION 'FAIL the platform limit is not kept'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % checks', n;
END
$t$;

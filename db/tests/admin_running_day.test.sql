-- Spec 017 part A (AC-ADS-02, 03, 10). Needs migrations 0001..0057. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; r text;
  ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); ai uuid := gen_random_uuid(); boss uuid := gen_random_uuid();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); hh uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rep uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, sup, ai, boss, cust, ck]) x;
  INSERT INTO mymeal.users (id, role) SELECT x, 'customer' FROM unnest(ARRAY[ops, sup, ai, boss, cust, ck]) x ON CONFLICT (id) DO NOTHING;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN ops THEN 'operations' WHEN sup THEN 'support' WHEN ai THEN 'ai_quality' ELSE 'super_admin' END
    WHERE id IN (ops, sup, ai, boss);
  UPDATE mymeal.users SET role = 'cook' WHERE id = ck;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (hh, cust, 'TEST home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, age_years) VALUES (gen_random_uuid(), hh, 'TEST person', 9);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version)
    VALUES (pl, hh, current_date, current_date + 6, 'pending_dietitian_review', true, 't', 't');
  INSERT INTO mymeal.ingredients (id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, fibre_per_100g)
    VALUES ('test_dal', 'Test dal', 200, 10, 30, 2, 5);
  WITH r AS (INSERT INTO mymeal.recipes (name, engine_version, prompt_version) VALUES ('TEST dish', 't', 't') RETURNING id),
       i AS (INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) SELECT id, 'test_dal', 80 FROM r RETURNING recipe_id),
       m AS (INSERT INTO mymeal.meals (plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version)
             SELECT pl, recipe_id, current_date + 1, 'lunch', 1, 't', 't' FROM i RETURNING id)
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT m.id, hp.id, 1.5 FROM m, mymeal.health_profiles hp WHERE hp.household_id = hh;
  INSERT INTO mymeal.cook_reports (id, cook_id, topic, detail) VALUES (rep, ck, 'app', 'TEST report');

  FOREACH r IN ARRAY ARRAY['admin_queue()', 'admin_overview()', 'admin_safety()', 'admin_review_queue()'] LOOP
    t := pg_temp.run(cust, format('select mymeal.%s::text', r));
    IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL customer read % %', r, t; END IF; n := n + 1;
  END LOOP;
  t := pg_temp.run(sup, 'select mymeal.admin_queue()::text');
  IF t NOT LIKE '%TEST report%' OR jsonb_array_length(t::jsonb->'plansWaiting') <> 0 THEN RAISE EXCEPTION 'FAIL support queue %', t; END IF; n := n + 1;
  t := pg_temp.run(sup, 'select mymeal.admin_safety()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support read the safety log %', t; END IF; n := n + 1;
  t := pg_temp.run(ai, 'select mymeal.admin_safety()::text');
  IF t LIKE 'ERR%' OR t::jsonb->'views' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL ai quality saw the audit log %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_review_plan(%L)::text', pl));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations opened a plan %', t; END IF; n := n + 1;
  t := pg_temp.run(ai, format('select mymeal.admin_review_plan(%L)::text', pl));
  IF t NOT LIKE '%TEST person%' THEN RAISE EXCEPTION 'FAIL reviewer open %', t; END IF; n := n + 1;
  IF t::jsonb->'people'->0->>'ageYears' IS DISTINCT FROM '9' THEN RAISE EXCEPTION 'FAIL reviewer cannot see a typed age %', t; END IF; n := n + 1;
  -- AC-SF-07: what is in the dish, and what each person gets of it (80 g at 200 kcal, 1.5 portions)
  IF t::jsonb->'meals'->0->'lines' IS DISTINCT FROM '[{"name": "Test dal", "grams": 80}]'::jsonb
     OR t::jsonb->'meals'->0->'eaters' IS DISTINCT FROM '[{"kcal": 240, "name": "TEST person", "portion": 1.5, "protein": 12}]'::jsonb THEN
    RAISE EXCEPTION 'FAIL AC-SF-07 reviewer cannot see amounts %', t::jsonb->'meals'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = ai AND action = 'review_plan' AND subject_household_id = hh;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL opening was not audited'; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_safety()::text');
  IF t NOT LIKE '%Flagged plan review%' THEN RAISE EXCEPTION 'FAIL super admin health views %', t; END IF; n := n + 1;
  t := pg_temp.run(ai, format('select mymeal.admin_review_decide(%L, ''rejected'', '''', null)::text', pl));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL rejected without a note %', t; END IF; n := n + 1;
  t := pg_temp.run(ai, format('select mymeal.admin_review_decide(%L, ''approved'', null, %L)::text', pl, (SELECT last_change_at FROM mymeal.meal_plans WHERE id = pl)));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL approve %', t; END IF; n := n + 1;
  IF pg_temp.run(ai, 'select mymeal.admin_review_queue()::text') LIKE '%' || pl || '%' THEN RAISE EXCEPTION 'FAIL approved plan still waiting'; END IF; n := n + 1;
  t := pg_temp.run(sup, format('select mymeal.close_cook_report(%L, '''')::text', rep));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL closed without a note %', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.close_cook_report(%L, ''x'')::text', rep));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL customer closed a report %', t; END IF; n := n + 1;
  t := pg_temp.run(sup, format('select mymeal.close_cook_report(%L, ''Done'')::text', rep));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL close %', t; END IF; n := n + 1;
  IF pg_temp.run(ops, 'select mymeal.admin_overview()::text') LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL overview'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

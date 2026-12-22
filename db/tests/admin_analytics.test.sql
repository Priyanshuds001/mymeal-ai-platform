-- Spec 018 part B (AC-ADX-06 to 08). Needs migrations 0001..0052. Rolls back: ends by raising PASSED.
-- Counts are compared with what was there before the test rows, so live data does not matter.
DO $t$
DECLARE
  n int := 0; t text; before jsonb; j jsonb; a jsonb; home uuid; plan uuid; meal uuid; d date := (now() at time zone 'Asia/Kolkata')::date;
  ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, sup, cust, cook]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN ops THEN 'operations' ELSE 'support' END WHERE id IN (ops, sup);
  UPDATE mymeal.users SET role = 'cook', full_name = 'TEST cook' WHERE id = cook;

  t := pg_temp.run(sup, 'select mymeal.admin_analytics(30)::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support read analytics %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select mymeal.admin_analytics(31)::text');
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL any period %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select count(*)::text from mymeal._visit_timing(current_date - 1)');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL visit helper is open %', t; END IF; n := n + 1;

  before := pg_temp.run(ops, 'select mymeal.admin_analytics(30)::text')::jsonb;
  -- the rows below are set up as the database owner, not as the admin who just asked
  PERFORM set_config('request.jwt.claims', '', true);

  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'TEST area', 'approved');
  INSERT INTO mymeal.households (owner_id, name, area, created_at) VALUES (cust, 'TEST home', 'TEST area', now() - interval '100 days') RETURNING id INTO home;
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind) VALUES (home, 'active', 'monthly');
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version)
    VALUES (home, d - 3, d, 'confirmed', 't', 't') RETURNING id INTO plan;
  INSERT INTO mymeal.assignments (household_id, plan_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (home, plan, cook, 'active', d - 3, '{lunch}', '12:00', '13:00');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, status, engine_version, prompt_version) VALUES (plan, d - 2, 'lunch', 'served', 't', 't') RETURNING id INTO meal;
  INSERT INTO mymeal.meal_status_events (meal_id, status, created_at) VALUES (meal, 'preparing', (d - 2 + time '12:05') at time zone 'Asia/Kolkata');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, engine_version, prompt_version) VALUES (plan, d - 1, 'lunch', 't', 't');

  j := pg_temp.run(ops, 'select mymeal.admin_analytics(30)::text')::jsonb;
  IF (j->>'households')::int - (before->>'households')::int <> 1 THEN RAISE EXCEPTION 'FAIL households %', j; END IF; n := n + 1;
  IF (j->>'cooksActive')::int - (before->>'cooksActive')::int <> 1 THEN RAISE EXCEPTION 'FAIL cooks %', j; END IF; n := n + 1;
  IF (j->>'served')::int - (before->>'served')::int <> 1 OR (j->>'due')::int - (before->>'due')::int <> 2
     OR (j->>'logged')::int - (before->>'logged')::int <> 1 THEN RAISE EXCEPTION 'FAIL meals %', j; END IF; n := n + 1;
  IF (j->>'retentionOf')::int - (before->>'retentionOf')::int <> 1 OR (j->>'retained')::int - (before->>'retained')::int <> 1 THEN RAISE EXCEPTION 'FAIL retention %', j; END IF; n := n + 1;
  IF jsonb_array_length(j->'weeks') <> 5 OR jsonb_array_length(j->'months') <> 5 THEN RAISE EXCEPTION 'FAIL series %', j; END IF; n := n + 1;
  SELECT x INTO a FROM jsonb_array_elements(j->'areas') x WHERE x->>'area' = 'TEST area';
  IF a IS NULL OR (a->>'households')::int <> 1 OR (a->>'cooks')::int <> 1 OR (a->>'due')::int <> 2 OR (a->>'late')::int <> 1 THEN RAISE EXCEPTION 'FAIL area %', a; END IF; n := n + 1;
  IF j::text ~ 'TEST home|TEST cook' THEN RAISE EXCEPTION 'FAIL a name is in the totals %', j; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

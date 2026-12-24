-- Spec 006 AC-PLN-22: a customer learns the result of our team's check, and nothing else about it. Needs migrations 0001..0103.
-- Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; r record; c int; denied boolean; changed timestamptz; who uuid;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); other uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); diet uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); plan uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.act(p_uid uuid) RETURNS void LANGUAGE sql AS $f$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, other, cook, diet]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust'), (other, 'customer', 'Other'), (cook, 'cook', 'Cook'), (diet, 'dietitian', 'Diet')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home'), (gen_random_uuid(), other, 'Next door');
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (house, cook, 'accepted');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version)
    VALUES (plan, house, today + 2, today + 8, 'pending_dietitian_review', true, 'e1', 'p1');

  -- nothing before the check
  PERFORM pg_temp.act(cust); SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.plan_check_result(plan); RESET ROLE;
  IF c <> 0 THEN RAISE 'FAIL AC-PLN-22 a result before any check'; END IF; n := n + 1;

  -- the latest check only
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (plan, diet, 'changes_requested', 'PRIVATE NOTE');
  SELECT last_change_at INTO changed FROM mymeal.meal_plans WHERE id = plan;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes, reviewed_change_at) VALUES (plan, diet, 'approved', 'PRIVATE NOTE', changed);
  PERFORM pg_temp.act(cust); SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.plan_check_result(plan);
  SELECT * INTO r FROM mymeal.plan_check_result(plan); RESET ROLE;
  IF c <> 1 OR r.decision <> 'approved' OR r.created_at IS NULL OR r.reviewed_change_at IS DISTINCT FROM changed THEN RAISE 'FAIL AC-PLN-22 owner sees % %', c, r; END IF; n := n + 1;

  -- never the note or who checked it
  IF to_jsonb(r)::text LIKE '%PRIVATE%' OR to_jsonb(r)::text LIKE '%' || diet || '%' THEN RAISE 'FAIL AC-PLN-22 private details: %', to_jsonb(r); END IF; n := n + 1;
  IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(to_jsonb(r)) k) <> ARRAY['created_at', 'decision', 'reviewed_change_at'] THEN RAISE 'FAIL AC-PLN-22 extra fields'; END IF; n := n + 1;
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.dietitian_reviews; RESET ROLE;
  IF c <> 0 THEN RAISE 'FAIL AC-PLN-22 the customer can read the checks themselves'; END IF; n := n + 1;

  -- nobody else: another customer, the home's own cook, a switched-off customer, a visitor
  FOREACH who IN ARRAY ARRAY[other, cook] LOOP
    PERFORM pg_temp.act(who); SET LOCAL ROLE authenticated;
    SELECT count(*) INTO c FROM mymeal.plan_check_result(plan); RESET ROLE;
    IF c <> 0 THEN RAISE 'FAIL AC-PLN-22 someone else sees the result'; END IF; n := n + 1;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE mymeal.users SET active = false WHERE id = cust;
  PERFORM pg_temp.act(cust); SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.plan_check_result(plan); RESET ROLE;
  IF c <> 0 THEN RAISE 'FAIL AC-PLN-22 a switched-off customer sees the result'; END IF; n := n + 1;
  IF has_function_privilege('anon', 'mymeal.plan_check_result(uuid)', 'execute') THEN RAISE 'FAIL AC-PLN-22 open to visitors'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

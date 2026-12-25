-- Spec 006 AC-PLN-43: a plan nobody can confirm any more is closed when the family's new plan is saved. Needs migrations 0001..0104.
-- Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; denied boolean; kind text; st text;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); house uuid := gen_random_uuid(); me uuid := gen_random_uuid();
  p0 uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; body jsonb; week jsonb;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, diet]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust'), (diet, 'dietitian', 'Diet')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (me, house, 'Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (house, me, 'given', 'v0');
  body := jsonb_build_object('household_id', house, 'start_date', today + 3, 'end_date', today + 9, 'status', 'pending_dietitian_review',
    'medical_flag', true, 'engine_version', 'e1', 'prompt_version', 'p1',
    'meals', jsonb_build_array(jsonb_build_object('slot_date', today + 3, 'slot', 'lunch', 'engine_version', 'e1', 'prompt_version', 'p1',
      'recipe', jsonb_build_object('name', 'Khichdi', 'method', 'Boil', 'prep_minutes', 25, 'engine_version', 'e1', 'prompt_version', 'p1',
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', 'rice_white', 'grams', 80))),
      'eaters', jsonb_build_array(jsonb_build_object('profile_id', me, 'portion', 1)))));

  SET LOCAL ROLE service_role;
  p0 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 20, 'end_date', today + 26));   -- another week
  p1 := mymeal.save_generated_plan(body);
  RESET ROLE;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (p1, diet, 'approved');

  -- a usable plan is not outdated
  SET LOCAL ROLE service_role;
  IF mymeal.plan_outdated(p1) THEN RAISE 'FAIL AC-PLN-43 a usable plan is called outdated'; END IF; n := n + 1;
  RESET ROLE;

  -- a new allergy: it can never be confirmed, and another approval does not help
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'peanut', 'severe');
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (p1, diet, 'approved');
  SET LOCAL ROLE service_role;
  IF NOT mymeal.plan_outdated(p1) THEN RAISE 'FAIL AC-PLN-43 an outdated plan is not noticed'; END IF; n := n + 1;

  -- a new plan that cannot be saved leaves the old one alone
  denied := false;
  BEGIN PERFORM mymeal.save_generated_plan(body || '{"meals": []}'); EXCEPTION WHEN check_violation THEN denied := true; END;
  RESET ROLE;
  SELECT status INTO st FROM mymeal.meal_plans WHERE id = p1;
  IF NOT denied OR st <> 'pending_dietitian_review' THEN RAISE 'FAIL AC-PLN-43 a failed save changed the old plan: %', st; END IF; n := n + 1;

  -- saving the new plan closes the old one, for that start date only; the new one can be approved and confirmed
  SET LOCAL ROLE service_role;
  p2 := mymeal.save_generated_plan(body);
  RESET ROLE;
  SELECT status INTO st FROM mymeal.meal_plans WHERE id = p1;
  IF st <> 'rejected' THEN RAISE 'FAIL AC-PLN-43 the old plan stays open: %', st; END IF; n := n + 1;
  SELECT status INTO st FROM mymeal.meal_plans WHERE id = p0;
  IF st <> 'pending_dietitian_review' THEN RAISE 'FAIL AC-PLN-43 another week was closed'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (p2, diet, 'approved');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT mymeal.confirm_plan(p2) THEN RAISE 'FAIL AC-PLN-43 the new plan cannot be confirmed'; END IF; n := n + 1;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);

  -- a running week is never replaced, whatever changed
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'milk', 'severe');
  FOREACH kind IN ARRAY ARRAY['confirmed', 'in_progress'] LOOP
    UPDATE mymeal.meal_plans SET status = kind WHERE id = p2;
    SET LOCAL ROLE service_role;
    IF mymeal.plan_outdated(p2) THEN RAISE 'FAIL AC-PLN-43 a % week is called outdated', kind; END IF; n := n + 1;
    RESET ROLE;
  END LOOP;

  -- nor one with a meal already cooked
  UPDATE mymeal.meal_plans SET status = 'pending_dietitian_review' WHERE id = p2;
  UPDATE mymeal.meals SET status = 'served' WHERE plan_id = p2;
  SET LOCAL ROLE service_role;
  IF mymeal.plan_outdated(p2) THEN RAISE 'FAIL AC-PLN-43 a week with a cooked meal is called outdated'; END IF; n := n + 1;
  p3 := mymeal.save_generated_plan(body);
  RESET ROLE;
  SELECT status INTO st FROM mymeal.meal_plans WHERE id = p2;
  IF st <> 'pending_dietitian_review' THEN RAISE 'FAIL AC-PLN-43 a week with a cooked meal was closed'; END IF; n := n + 1;

  -- the new plan closes a stuck plan whose days it shares, whatever day each starts, and no other
  UPDATE mymeal.meal_plans SET status = 'rejected' WHERE household_id = house;
  SET LOCAL ROLE service_role;
  p0 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 9, 'end_date', today + 15));    -- shares its first day
  p1 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 1, 'end_date', today + 3));     -- shares its last day
  p2 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 10, 'end_date', today + 16));   -- starts the day after
  RESET ROLE;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'sesame', 'severe');
  SET LOCAL ROLE service_role;
  p4 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 5, 'end_date', today + 8));     -- a usable one in the way
  p3 := mymeal.save_generated_plan(body);
  RESET ROLE;
  SELECT string_agg(p.status, ' ' ORDER BY x.o) INTO st FROM unnest(ARRAY[p0, p1, p2, p4]) WITH ORDINALITY x(id, o) JOIN mymeal.meal_plans p ON p.id = x.id;
  IF st <> 'rejected rejected pending_dietitian_review pending_dietitian_review' THEN RAISE 'FAIL AC-PLN-43 overlapping plans: %', st; END IF; n := n + 1;

  -- a week paused for the dietitian: an old check on a day gone by does not matter, because an approval looks at the coming meals only
  week := body || jsonb_build_object('start_date', today - 2, 'end_date', today + 4, 'status', 'validated', 'medical_flag', false, 'meals',
    (SELECT jsonb_agg((body -> 'meals' -> 0) || jsonb_build_object('slot_date', today - 2 + g)) FROM generate_series(0, 6) g));
  SET LOCAL ROLE service_role; p0 := mymeal.save_generated_plan(week); RESET ROLE;
  UPDATE mymeal.meal_plans SET confirmed_at = now(), held_from = 'in_progress', status = 'pending_dietitian_review', medical_flag = true WHERE id = p0;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'soy', 'severe');
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE plan_id = p0 AND slot_date >= today;
  SET LOCAL ROLE service_role;
  IF mymeal.plan_outdated(p0) THEN RAISE 'FAIL AC-PLN-43 a paused week an approval can restart is called outdated'; END IF; n := n + 1;
  RESET ROLE;

  -- a week that has begun is history: never closed, even with coming meals nobody can release and nothing marked as cooked
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'gluten', 'severe');
  SET LOCAL ROLE service_role;
  PERFORM mymeal.save_generated_plan(body || jsonb_build_object('start_date', today, 'end_date', today + 6));
  RESET ROLE;
  SELECT status INTO st FROM mymeal.meal_plans WHERE id = p0;
  IF st <> 'pending_dietitian_review' THEN RAISE 'FAIL AC-PLN-43 a week that had begun was closed'; END IF; n := n + 1;

  -- a paused week that has not begun, with coming meals an approval cannot release, is replaced
  SET LOCAL ROLE service_role; p0 := mymeal.save_generated_plan(body || jsonb_build_object('start_date', today + 30, 'end_date', today + 36, 'meals',
    jsonb_build_array((body -> 'meals' -> 0) || jsonb_build_object('slot_date', today + 30)))); RESET ROLE;
  UPDATE mymeal.meal_plans SET confirmed_at = now(), held_from = 'confirmed' WHERE id = p0;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'tree_nut', 'severe');
  SET LOCAL ROLE service_role;
  IF NOT mymeal.plan_outdated(p0) THEN RAISE 'FAIL AC-PLN-43 a paused week that cannot restart is not noticed'; END IF; n := n + 1;
  RESET ROLE;

  -- only the server may ask or save
  SELECT count(*) INTO c FROM unnest(ARRAY['anon', 'authenticated']) r
    WHERE has_function_privilege(r, 'mymeal.plan_outdated(uuid)', 'execute') OR has_function_privilege(r, 'mymeal.save_generated_plan(jsonb)', 'execute');
  IF c <> 0 THEN RAISE 'FAIL AC-PLN-43 open to customers'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

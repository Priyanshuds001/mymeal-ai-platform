-- Spec 006 part 2b: AC-PLN-38, 40, 41 (database side) for migration 0016. Fixtures are created as the table owner;
-- checks run as roles "authenticated" and "service_role". Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  c int;
  c2 int;
  denied boolean;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  v_plan uuid;  v_plan2 uuid;  v_meal uuid;  v_offers uuid[];  v_status text;
  payload jsonb;  payload2 jsonb;  bad jsonb;  options jsonb;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust1, 'customer', 'Cust1'), (cust2, 'customer', 'Cust2')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust1, 'Kulkarni'), (h2, cust2, 'Sharma');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1, h1, 'Asha', 'self', true), (p2, h2, 'Meera', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, p1, 'given', 'v0'), (h2, p2, 'given', 'v0');

  payload := jsonb_build_object(
    'household_id', h1, 'start_date', today + 10, 'end_date', today + 16, 'status', 'pending_dietitian_review', 'medical_flag', true,
    'engine_version', 'e1', 'prompt_version', 'p1', 'reasons', jsonb_build_array('diabetes'),
    'defaults', jsonb_build_object('spice', 'medium', 'oil', 'low'), 'skipped_members', '[]'::jsonb,
    'fasting', jsonb_build_array(jsonb_build_object('memberId', p1, 'day', 1, 'type', 'upvas_food')),
    'meals', jsonb_build_array(
      jsonb_build_object('slot_date', today + 10, 'slot', 'lunch', 'engine_version', 'e1', 'prompt_version', 'p1',
        'recipe', jsonb_build_object('name', 'Poha', 'method', 'Steam', 'prep_minutes', 20, 'oil_level', 'regular', 'spice', 'mild', 'packed', true,
          'engine_version', 'e1', 'prompt_version', 'p1', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', 'poha', 'grams', 60))),
        'eaters', jsonb_build_array(jsonb_build_object('profile_id', p1, 'portion', 1.25))),
      jsonb_build_object('slot_date', today + 10, 'slot', 'dinner', 'engine_version', 'e1', 'prompt_version', 'p1',
        'recipe', jsonb_build_object('name', 'Khichdi', 'method', 'Boil', 'prep_minutes', 25, 'engine_version', 'e1', 'prompt_version', 'p1',
          'lines', jsonb_build_array(jsonb_build_object('ingredient_id', 'rice_white', 'grams', 80))),
        'eaters', jsonb_build_array(jsonb_build_object('profile_id', p1, 'portion', 1)))));

  -- ===== nobody signed in can call the server functions (AC-PLN-40, 38) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.save_generated_plan(payload); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-40 a customer saved a generated plan'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.offer_swaps(gen_random_uuid(), '[]'::jsonb); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-38 a customer offered swaps'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== the server saves a whole plan (AC-PLN-40) =====
  SET LOCAL ROLE service_role;
  v_plan := mymeal.save_generated_plan(payload);
  RESET ROLE;
  SELECT status INTO v_status FROM mymeal.meal_plans WHERE id = v_plan;
  IF v_status <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-PLN-40 plan status not saved'; END IF; n := n + 1;
  IF NOT (SELECT medical_flag FROM mymeal.meal_plans WHERE id = v_plan) THEN RAISE EXCEPTION 'FAIL AC-PLN-40 medical flag not saved'; END IF; n := n + 1;
  IF (SELECT reasons FROM mymeal.meal_plans WHERE id = v_plan) <> ARRAY['diabetes'] THEN RAISE EXCEPTION 'FAIL AC-PLN-40 reasons not saved'; END IF; n := n + 1;
  IF (SELECT defaults ->> 'oil' FROM mymeal.meal_plans WHERE id = v_plan) <> 'low' THEN RAISE EXCEPTION 'FAIL AC-PLN-40 defaults not saved'; END IF; n := n + 1;
  IF (SELECT jsonb_array_length(fasting) FROM mymeal.meal_plans WHERE id = v_plan) <> 1 THEN RAISE EXCEPTION 'FAIL AC-PLN-40 fasting not saved'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meals WHERE plan_id = v_plan;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-40 expected 2 meals, got %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meals WHERE plan_id = v_plan AND checked_at IS NOT NULL;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-40 the server must stamp checked_at on every meal'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meal_eaters e JOIN mymeal.meals m ON m.id = e.meal_id WHERE m.plan_id = v_plan;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-40 expected 2 eaters, got %', c; END IF; n := n + 1;
  IF (SELECT e.portion FROM mymeal.meal_eaters e JOIN mymeal.meals m ON m.id = e.meal_id WHERE m.plan_id = v_plan AND m.slot = 'lunch') <> 1.25 THEN
    RAISE EXCEPTION 'FAIL AC-PLN-40 portion not saved'; END IF; n := n + 1;
  IF (SELECT r.oil_level || r.spice || r.packed::text FROM mymeal.meals m JOIN mymeal.recipes r ON r.id = m.recipe_id WHERE m.plan_id = v_plan AND m.slot = 'lunch') <> 'regularmildtrue' THEN
    RAISE EXCEPTION 'FAIL AC-PLN-40 recipe oil, spice or packed not saved'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.recipe_ingredients i JOIN mymeal.meals m ON m.recipe_id = i.recipe_id WHERE m.plan_id = v_plan;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-40 expected 2 ingredient lines, got %', c; END IF; n := n + 1;

  -- ===== all or nothing: a person from another household stops the whole save (AC-PLN-40) =====
  SELECT count(*) INTO c FROM mymeal.recipes;
  SELECT count(*) INTO c2 FROM mymeal.meal_plans;
  bad := jsonb_set(payload, '{meals,1,eaters,0,profile_id}', to_jsonb(p2::text));
  denied := false;
  SET LOCAL ROLE service_role;
  BEGIN PERFORM mymeal.save_generated_plan(bad); EXCEPTION WHEN check_violation THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-40 a plan naming a stranger was saved'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.recipes) <> c OR (SELECT count(*) FROM mymeal.meal_plans) <> c2 THEN
    RAISE EXCEPTION 'FAIL AC-PLN-40 a refused plan left rows behind'; END IF; n := n + 1;
  denied := false;
  SET LOCAL ROLE service_role;
  BEGIN PERFORM mymeal.save_generated_plan(jsonb_set(payload, '{meals}', '[]'::jsonb)); EXCEPTION WHEN check_violation THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-40 a plan with no meals was saved'; END IF; n := n + 1;

  -- ===== offers, then the customer chooses one (AC-PLN-38, 41) =====
  payload2 := jsonb_set(jsonb_set(jsonb_set(payload, '{status}', '"validated"'), '{medical_flag}', 'false'), '{start_date}', to_jsonb((today + 20)::text));
  payload2 := jsonb_set(jsonb_set(payload2, '{end_date}', to_jsonb((today + 26)::text)), '{meals,0,slot_date}', to_jsonb((today + 20)::text));
  payload2 := jsonb_set(payload2, '{meals,1,slot_date}', to_jsonb((today + 20)::text));
  SET LOCAL ROLE service_role;
  v_plan2 := mymeal.save_generated_plan(payload2);
  RESET ROLE;
  SELECT id INTO v_meal FROM mymeal.meals WHERE plan_id = v_plan2 AND slot = 'lunch';
  options := jsonb_build_array(
    jsonb_build_object('portions', jsonb_build_object(p1::text, 1.1),
      'recipe', jsonb_build_object('name', 'Upma', 'method', 'Roast', 'prep_minutes', 15, 'engine_version', 'e2', 'prompt_version', 'p2',
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', 'poha', 'grams', 50)))),
    jsonb_build_object('portions', jsonb_build_object(p1::text, 1.3),
      'recipe', jsonb_build_object('name', 'Dalia', 'method', 'Boil', 'prep_minutes', 30, 'engine_version', 'e2', 'prompt_version', 'p2',
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', 'rice_white', 'grams', 70)))));
  SET LOCAL ROLE service_role;
  v_offers := mymeal.offer_swaps(v_meal, options);
  RESET ROLE;
  IF cardinality(v_offers) <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-38 expected 2 offers'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.swap_offers WHERE meal_id = v_meal) <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-38 offers not saved'; END IF; n := n + 1;
  IF (SELECT portions ->> p1::text FROM mymeal.swap_offers WHERE id = v_offers[2])::numeric <> 1.3 THEN RAISE EXCEPTION 'FAIL AC-PLN-38 offer portion not saved'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.recipes WHERE name IN ('Upma', 'Dalia')) <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-38 offer recipes not saved'; END IF; n := n + 1;

  denied := false;
  SET LOCAL ROLE service_role;
  BEGIN PERFORM mymeal.offer_swaps(gen_random_uuid(), options); EXCEPTION WHEN no_data_found THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-38 offers for an unknown meal were saved'; END IF; n := n + 1;

  -- another customer cannot use the offer
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(v_offers[1]); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-41 another household chose an offer'; END IF; n := n + 1;

  -- the owner can, and the meal becomes that recipe
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.choose_swap(v_offers[2]);
  RESET ROLE;
  IF (SELECT r.name FROM mymeal.meals m JOIN mymeal.recipes r ON r.id = m.recipe_id WHERE m.id = v_meal) <> 'Dalia' THEN
    RAISE EXCEPTION 'FAIL AC-PLN-38 the chosen recipe was not used'; END IF; n := n + 1;
  IF (SELECT portion FROM mymeal.meal_eaters WHERE meal_id = v_meal AND profile_id = p1) <> 1.3 THEN RAISE EXCEPTION 'FAIL AC-PLN-38 the offer portion was not applied'; END IF; n := n + 1;
  IF (SELECT used_at FROM mymeal.swap_offers WHERE id = v_offers[2]) IS NULL THEN RAISE EXCEPTION 'FAIL AC-PLN-38 the offer was not marked used'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

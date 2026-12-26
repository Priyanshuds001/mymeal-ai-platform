-- AC-SF-03 (migration 0097). Needs migrations 0001..0097. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; r record; v jsonb;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  house uuid := gen_random_uuid(); me uuid := gen_random_uuid(); kid uuid := gen_random_uuid(); rec uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); meal uuid := gen_random_uuid();
BEGIN
  -- the same sentences as lib/onboarding/allergens.test.ts and to-household-draft.test.ts
  FOR r IN SELECT * FROM (VALUES
    ('peanut allergy', '{peanut}'::text[]), ('alergic to peanuts', '{peanut}'), ('peanut alergy', '{peanut}'), ('allegic to peanut', '{peanut}'), ('elergy peanut', '{peanut}'),
    ('bad reaction to peanuts', '{peanut}'), ('prawn alergy and kiwi', '{prawn alergy and kiwi,shellfish}'), ('मूंगफली से एलर्जी', '{मूंगफली से एलर्जी}'), ('शेंगदाण्याची ॲलर्जी', '{शेंगदाण्याची ॲलर्जी}'),
    ('large onions', '{}'), ('no alergies', '{}'), ('dust alergy', '{}'), ('energy drinks', '{}'), ('No peanuts - severe allergy', '{peanut}'), ('No known allergies except peanut', '{peanut}'),
    ('Tree nuts allergy', '{tree_nut}'), ('coeliac disease', '{gluten}'), ('Lactose intolerant', '{milk}'),
    ('kiwi allergy', '{kiwi allergy}'), ('peanut and kiwi allergy', '{peanut,peanut and kiwi allergy}'), ('No brinjal - allergy', '{no brinjal - allergy}'),
    ('Skin allergy from brinjal', '{skin allergy from brinjal}'), ('Dust and kiwi allergy', '{dust and kiwi allergy}'),
    ('Animal products allergy', '{animal products allergy}'), ('skin allergy from peanuts', '{peanut}'),
    ('dust allergy', '{}'), ('Skin allergy', '{}'), ('seasonal allergies in spring', '{}'), ('allergic to cat hair', '{}'), ('bee sting allergy', '{}'),
    ('no drug allergies', '{}'), ('no allergies', '{}'), ('None, no food allergies', '{}'), ('No allergies that I know of', '{}'),
    ('brinjal', '{}'), ('peanuts', '{}'), ('lupus', '{}'), (NULL, '{}')) x(said, want)
  LOOP
    IF mymeal.written_allergies(ARRAY[r.said]) IS DISTINCT FROM r.want THEN
      RAISE EXCEPTION 'FAIL AC-SF-03 "%" gave %, not %', r.said, mymeal.written_allergies(ARRAY[r.said]), r.want; END IF;
    n := n + 1;
  END LOOP;
  IF mymeal.written_allergies(NULL) <> '{}' THEN RAISE EXCEPTION 'FAIL no list'; END IF; n := n + 1;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, cook, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust, 'customer', NULL, 'Cust'), (cook, 'cook', NULL, 'Cook'), (ops, 'admin', 'operations', 'Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (house, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder, dislikes, unmapped_conditions)
    VALUES (me, house, 'Asha', true, '{okra}', '{coeliac disease,dust allergy,HIV and peanut allergy,PCOS with lactose intolerance}'), (kid, house, 'Ravi', false, '{kiwi allergy}', '{}');
  INSERT INTO mymeal.food_preferences (profile_id, dislikes) VALUES (me, '{peanut allergy,brinjal}')
    ON CONFLICT (profile_id) DO UPDATE SET dislikes = EXCLUDED.dislikes;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (house, me, 'given', '1', cust), (house, kid, 'given', '1', cust);
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (me, 'peanut', 'severe');

  -- every place it can be written, each named once, and nothing that is only a dislike
  v := mymeal.avoid_list(house);
  IF v <> '["another allergy (ask our team)", "gluten", "milk", "peanut"]' THEN RAISE EXCEPTION 'FAIL AC-SF-03 avoid list %', v; END IF; n := n + 1;

  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (house, cook, 'accepted');
  UPDATE mymeal.assignments SET start_date = today, meals = ARRAY['lunch'] WHERE household_id = house;
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rec, 'Dal', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, reasons)
    VALUES (plan, house, today, today + 6, 'confirmed', 'e1', 'p1', '{medical condition}');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (meal, plan, rec, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (meal, me, 1);

  -- the cook's own screen, signed in as the cook
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v := mymeal.cook_today(today);
  RESET ROLE;
  IF position('another allergy (ask our team)' in v::text) = 0 OR position('gluten' in v::text) = 0 THEN RAISE EXCEPTION 'FAIL AC-SF-03 the cook is not told: %', v; END IF; n := n + 1;
  -- AC-COOK-02: a sentence can hold a diagnosis, so the cook gets only the names of known allergens
  IF v::text ~* '(hiv|pcos|coeliac|intoleran)' THEN RAISE EXCEPTION 'FAIL AC-COOK-02 the cook sees a condition: %', v; END IF; n := n + 1;

  -- and the admin's, when choosing a cook
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  v := mymeal.admin_homes();
  PERFORM set_config('request.jwt.claims', '', true);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) x WHERE x ->> 'id' = house::text AND x -> 'avoid' ? 'another allergy (ask our team)' AND x::text !~* '(hiv|pcos)') THEN
    RAISE EXCEPTION 'FAIL AC-SF-03 the admin is not told: %', v; END IF; n := n + 1;

  -- nobody signed in can call the reader directly
  IF has_function_privilege('authenticated', 'mymeal.written_allergies(text[])', 'execute') OR has_function_privilege('anon', 'mymeal.written_allergies(text[])', 'execute') THEN
    RAISE EXCEPTION 'FAIL written_allergies is open'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

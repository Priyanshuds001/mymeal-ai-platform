-- Spec 004 / 006 part 2b: AC-ONB-35, 36 for migration 0017. Fixtures are created as the table owner; checks run as role "authenticated".
-- Expected result: ERROR "PASSED <n> assertions" (the error rolls the fixtures back).
DO $t$
DECLARE
  n int := 0;
  c int;
  denied boolean;
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();  staff uuid := gen_random_uuid();
  started jsonb;  again jsonb;  h1 uuid;  holder uuid;
  kid uuid := gen_random_uuid();
  v int;  doc jsonb;  allergy uuid;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, staff]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust1, 'customer', 'Asha'), (cust2, 'customer', 'Meera')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (staff, 'admin', 'operations', 'Staff')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role;

  -- ===== starting a household (AC-ONB-35) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  started := mymeal.start_household('Kulkarni');
  h1 := (started ->> 'household_id')::uuid;  holder := (started ->> 'holder_id')::uuid;
  again := mymeal.start_household('Other name');
  IF again IS DISTINCT FROM started THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-35 starting twice made a second household'; END IF; n := n + 1;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.households WHERE owner_id = cust1;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-35 expected one household, got %', c; END IF; n := n + 1;
  IF (SELECT name FROM mymeal.health_profiles WHERE id = holder) <> 'Asha' OR NOT (SELECT is_account_holder FROM mymeal.health_profiles WHERE id = holder) THEN
    RAISE EXCEPTION 'FAIL AC-ONB-35 the account holder was not created from the sign-in name'; END IF; n := n + 1;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.start_household('x'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-35 staff started a household'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== a save carries the answers, the consent and the change record together (AC-ONB-35, 36) =====
  doc := jsonb_build_object(
    'household', jsonb_build_object('mealsWanted', jsonb_build_array('breakfast', 'dinner'), 'visitWindows', jsonb_build_array('morning'),
      'cuisines', jsonb_build_array('north_indian'), 'dislikes', jsonb_build_array('bitter gourd'), 'spice', 'mild', 'oil', 'low', 'weeklyBudgetInr', 3000,
      'equipment', jsonb_build_array('gas_stove')),
    'members', jsonb_build_array(
      jsonb_build_object('id', holder, 'name', 'Asha', 'isAccountHolder', true, 'relation', 'self', 'sex', 'female', 'ageYears', 34, 'heightCm', 160,
        'weightKg', 62, 'targetWeightKg', 58, 'goal', 'lose', 'pace', 'steady', 'activity', 'light', 'diet', 'vegetarian', 'allergiesDeclared', true,
        'allergies', jsonb_build_array(jsonb_build_object('allergen', 'peanut', 'severity', 'severe')), 'typedAllergies', jsonb_build_array('jackfruit'),
        'conditionsDeclared', true, 'conditions', jsonb_build_array('diabetes'), 'packedLunch', true,
        'fasting', jsonb_build_array(jsonb_build_object('kind', 'weekday', 'weekday', 1, 'type', 'upvas_food', 'rockSalt', true)))));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v := mymeal.save_household_answers(h1, 0, doc,
    jsonb_build_array(jsonb_build_object('profile_id', holder, 'field', 'weightKg', 'effect', 'now', 'kind', 'health')),
    jsonb_build_array(jsonb_build_object('profile_id', holder, 'action', 'given', 'version', 'v0')));
  RESET ROLE;
  IF v <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-35 version should be 1, got %', v; END IF; n := n + 1;
  IF NOT (SELECT sex = 'female' AND age_years = 34 AND goal = 'lose' AND pace = 'steady' AND packed_lunch AND conditions_declared AND conditions = ARRAY['diabetes']
          FROM mymeal.health_profiles WHERE id = holder) THEN RAISE EXCEPTION 'FAIL AC-ONB-35 the person was not saved'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.allergies WHERE profile_id = holder AND allergen = 'peanut' AND NOT typed AND confirmed) <> 1
     OR (SELECT count(*) FROM mymeal.allergies WHERE profile_id = holder AND allergen = 'jackfruit' AND typed AND NOT confirmed) <> 1 THEN
    RAISE EXCEPTION 'FAIL AC-ONB-35 allergies were not saved as picked and typed'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.fasting_days WHERE profile_id = holder AND kind = 'weekday' AND weekday = 1) <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-35 fasting rule not saved'; END IF; n := n + 1;
  IF NOT (SELECT spice = 'mild' AND weekly_budget_inr = 3000 AND meal_times = '["breakfast","dinner"]'::jsonb AND visit_windows = '["morning"]'::jsonb AND equipment = ARRAY['gas_stove']
          FROM mymeal.food_preferences WHERE profile_id = holder) THEN RAISE EXCEPTION 'FAIL AC-ONB-35 household answers were not saved on the account holder'; END IF; n := n + 1;
  IF NOT mymeal.has_consent(holder) THEN RAISE EXCEPTION 'FAIL AC-ONB-36 consent was not recorded with the save'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.profile_changes WHERE profile_id = holder AND field = 'weightKg' AND actor_id = cust1) <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-36 change record missing'; END IF; n := n + 1;
  IF (SELECT answers_version FROM mymeal.households WHERE id = h1) <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-35 version not bumped'; END IF; n := n + 1;

  -- ===== an older copy is refused and changes nothing (AC-ONB-35) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.save_household_answers(h1, 0, jsonb_set(doc, '{members,0,name}', '"Changed"'), '[]', '[]'); EXCEPTION WHEN serialization_failure THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-35 a stale save was accepted'; END IF; n := n + 1;
  IF (SELECT name FROM mymeal.health_profiles WHERE id = holder) <> 'Asha' THEN RAISE EXCEPTION 'FAIL AC-ONB-35 a refused save changed the name'; END IF; n := n + 1;

  -- ===== another customer cannot save into this household =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.save_household_answers(h1, 1, doc, '[]', '[]'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-35 another customer saved into this household'; END IF; n := n + 1;

  -- ===== health details for someone without consent are refused, and the whole save is undone (AC-ONB-08, 36) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN
    PERFORM mymeal.save_household_answers(h1, 1, jsonb_set(doc, '{members}', (doc -> 'members') || jsonb_build_array(
      jsonb_build_object('id', kid, 'name', 'Kabir', 'isAccountHolder', false, 'relation', 'child', 'sex', 'male', 'heightCm', 120))), '[]', '[]');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-08 health details were saved without consent'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.health_profiles WHERE id = kid) THEN RAISE EXCEPTION 'FAIL AC-ONB-36 a refused save left a person behind'; END IF; n := n + 1;
  IF (SELECT answers_version FROM mymeal.households WHERE id = h1) <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-35 a refused save bumped the version'; END IF; n := n + 1;

  -- ===== a second person with consent saves; an admin's allergy mapping survives the next save =====
  doc := jsonb_set(doc, '{members}', (doc -> 'members') || jsonb_build_array(
    jsonb_build_object('id', kid, 'name', 'Kabir', 'isAccountHolder', false, 'relation', 'child', 'sex', 'male', 'ageYears', 8, 'heightCm', 120, 'weightKg', 25, 'goal', 'healthy_growth')));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v := mymeal.save_household_answers(h1, 1, doc, '[]', jsonb_build_array(jsonb_build_object('profile_id', kid, 'action', 'given', 'version', 'v0')));
  RESET ROLE;
  IF v <> 2 OR NOT mymeal.has_consent(kid) OR (SELECT goal FROM mymeal.health_profiles WHERE id = kid) <> 'healthy_growth' THEN RAISE EXCEPTION 'FAIL AC-ONB-35 second person'; END IF; n := n + 1;

  SELECT id INTO allergy FROM mymeal.allergies WHERE profile_id = holder AND allergen = 'jackfruit';
  UPDATE mymeal.allergies SET allergen = 'gluten', confirmed = true WHERE id = allergy;   -- what admin_map_allergy does
  -- the screen now sees "gluten" as an ordinary allergy and sends it back as one
  doc := jsonb_set(doc, '{members,0,allergies}', '[{"allergen":"peanut","severity":"severe"},{"allergen":"gluten","severity":"moderate"}]');
  doc := jsonb_set(doc, '{members,0,typedAllergies}', '[]');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v := mymeal.save_household_answers(h1, 2, doc, '[]', '[]');
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.allergies WHERE profile_id = holder AND allergen = 'gluten';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-13 an admin''s mapped allergy was duplicated or lost (% rows)', c; END IF; n := n + 1;
  IF (SELECT typed AND confirmed FROM mymeal.allergies WHERE id = allergy) IS NOT TRUE THEN RAISE EXCEPTION 'FAIL AC-ONB-13 the mapping was undone'; END IF; n := n + 1;

  -- ===== removing a person withdraws their consent in the same save and keeps the records (AC-ONB-36) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v := mymeal.save_household_answers(h1, 3, jsonb_set(doc, '{members}', jsonb_build_array(doc -> 'members' -> 0)),
    jsonb_build_array(jsonb_build_object('profile_id', kid, 'field', 'member_removed', 'effect', 'now', 'kind', 'health')),
    jsonb_build_array(jsonb_build_object('profile_id', kid, 'action', 'withdrawn', 'version', 'v0')));
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM mymeal.health_profiles WHERE id = kid) THEN RAISE EXCEPTION 'FAIL AC-ONB-36 the person was not removed'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.consent_records WHERE profile_id = kid AND action = 'withdrawn')
     OR (SELECT count(*) FROM mymeal.consent_records WHERE profile_id = kid) <> 2 THEN RAISE EXCEPTION 'FAIL AC-ONB-36 consent records for the removed person'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.profile_changes WHERE profile_id = kid AND field = 'member_removed') THEN RAISE EXCEPTION 'FAIL AC-ONB-36 removal not logged'; END IF; n := n + 1;
  IF mymeal.has_consent(kid) THEN RAISE EXCEPTION 'FAIL AC-ONB-36 the removed person still has consent'; END IF; n := n + 1;

  -- ===== nobody signed in cannot call the functions =====
  SET LOCAL ROLE anon;
  denied := false;
  BEGIN PERFORM mymeal.start_household('x'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-35 anon started a household'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

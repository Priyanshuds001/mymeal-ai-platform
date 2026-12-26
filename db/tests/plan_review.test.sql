-- Spec 006: AC-PLN-15..17, 20..25, 28..33 (database side). Fixtures are created as the table owner; checks run as role "authenticated".
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  c int;
  txt text;
  denied boolean;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  cook uuid := gen_random_uuid();   ops uuid := gen_random_uuid();   support uuid := gen_random_uuid();
  aiq uuid := gen_random_uuid();    diet uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     pc uuid := gen_random_uuid();    p2 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid();     r2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid();     pb uuid := gen_random_uuid();    pf uuid := gen_random_uuid();   pr uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();     m2 uuid := gen_random_uuid();    m3 uuid := gen_random_uuid();   mlate uuid := gen_random_uuid();
  mb1 uuid := gen_random_uuid();    mb2 uuid := gen_random_uuid();   mf1 uuid := gen_random_uuid();  mr1 uuid := gen_random_uuid();
  pause1 uuid;  pause2 uuid;  offer uuid;  offer2 uuid;  offer3 uuid;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, cook, ops, support, aiq, diet]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(cook,'cook',NULL,'Cook'),(ops,'admin','operations','Ops'),
    (support,'admin','support','Support'),(aiq,'admin','ai_quality','AIQ'),(diet,'dietitian',NULL,'Diet')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust1, 'Kulkarni'), (h2, cust2, 'Sharma');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES
    (p1, h1, 'Asha', 'self', true), (pc, h1, 'Aarav', 'child', false), (p2, h2, 'Meera', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, p1, 'given', 'v0'), (h1, pc, 'given', 'v0'), (h2, p2, 'given', 'v0');
  -- since spec 007 (migration 0013) only an approved cook can hold a home
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h1, cook, 'accepted');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (r1, 'Dal', 'e1', 'p1'), (r2, 'Khichdi', 'e2', 'p2');

  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pa, h1, today + 10, today + 16, 'validated', false, 'e1', 'p1'),
    (pb, h1, today + 14, today + 20, 'validated', false, 'e1', 'p1'),
    (pf, h1, today + 12, today + 18, 'pending_dietitian_review', true, 'e1', 'p1'),
    (pr, h1, today + 12, today + 18, 'pending_dietitian_review', true, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (m1, pa, r1, today + 10, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (m2, pa, r1, today + 10, 'dinner', 1, 'e1', 'p1', clock_timestamp()),
    (m3, pa, r1, today + 11, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mlate, pa, r1, today, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mb1, pb, r1, today + 14, 'lunch', 1, 'e1', 'p1', NULL),
    (mb2, pb, r1, today + 14, 'dinner', 1, 'e1', 'p1', clock_timestamp()),
    (mf1, pf, r1, today + 12, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mr1, pr, r1, today + 12, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES
    (m1, p1, 1), (m2, p1, 1), (m3, p1, 1), (m3, pc, 1), (mlate, p1, 1), (mb1, p1, 1), (mb1, pc, 1), (mb2, p1, 1), (mf1, p1, 1), (mf1, pc, 1), (mr1, p1, 1);

  -- ===== direct writes are closed (AC-PLN-31) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN UPDATE mymeal.meals SET recipe_id = r2 WHERE id = m2; GET DIAGNOSTICS c = ROW_COUNT; denied := c = 0; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-31 customer edited a meal directly'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = pb;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-31 customer confirmed a plan directly'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.meals (plan_id, recipe_id, slot_date, slot, engine_version, prompt_version) VALUES (pa, r1, today + 12, 'lunch', 'e1', 'p1');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-31 customer inserted a meal'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.meal_swaps (household_id, plan_id, meal_id, kind) VALUES (h1, pa, m1, 'swap');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-30 customer wrote swap evidence directly'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (m2, r2);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-07 customer wrote a swap offer'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.service_pauses (household_id, start_date, end_date) VALUES (h1, today + 30, today + 31);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 customer wrote a pause directly'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.meal_eaters SET portion = 2 WHERE meal_id = m1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-13 customer changed a portion directly'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== skip a meal (AC-PLN-15) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.skip_meal(m1); n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.skip_meal(m1);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-15 skipped twice'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.skip_meal(mlate);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-14 skipped after the cut-off'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.skip_meal(m2);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-15 skipped another household meal'; END IF; n := n + 1;
  RESET ROLE;
  SELECT status || ':' || skip_reason INTO txt FROM mymeal.meals WHERE id = m1;
  IF txt <> 'skipped:skipped' THEN RAISE EXCEPTION 'FAIL AC-PLN-15 meal state %', txt; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cook;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-PLN-15 cook not told %', c; END IF; n := n + 1;

  -- ===== pause (AC-PLN-16, 18) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT mymeal.pause_service(h1, today + 10, today + 11) INTO c;
  IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 pause skipped % meals', c; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.pause_service(h1, today + 11, today + 12);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-18 overlapping pause accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.pause_service(h1, today - 1, today);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 pause in the past accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.pause_service(h1, today + 40, today + 70);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 31 day pause accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.pause_service(h1, today + 50, today + 45);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 end before start accepted'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.pause_service(h1, today + 60, today + 61);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-19 paused another household'; END IF; n := n + 1;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cook;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-PLN-16 cook told % times, expected one notice per action', c; END IF; n := n + 1;
  SELECT id INTO pause1 FROM mymeal.service_pauses WHERE household_id = h1;

  -- ===== shorten, then cancel with consent withdrawn (AC-PLN-17) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT mymeal.end_pause(pause1, today + 10) INTO c;
  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 shortening resumed % meals', c; END IF; n := n + 1;
  RESET ROLE;
  SELECT status INTO txt FROM mymeal.meals WHERE id = m3;
  IF txt <> 'scheduled' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 m3 not back %', txt; END IF; n := n + 1;
  SELECT status INTO txt FROM mymeal.meals WHERE id = m2;
  IF txt <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 m2 resumed too early %', txt; END IF; n := n + 1;
  SELECT status INTO txt FROM mymeal.meals WHERE id = m1;
  IF txt <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 own skip undone'; END IF; n := n + 1;

  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, pc, 'withdrawn', 'v0');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.pause_service(h1, today + 11, today + 11);
  SELECT id INTO pause2 FROM mymeal.service_pauses WHERE household_id = h1 AND start_date = today + 11;
  SELECT mymeal.end_pause(pause2, NULL) INTO c;
  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 a meal came back for someone with no consent'; END IF; n := n + 1;
  SELECT mymeal.end_pause(pause1, NULL) INTO c;
  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 cancel resumed % meals', c; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.end_pause(pause1, NULL);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 a cancelled pause was cancelled again'; END IF; n := n + 1;
  RESET ROLE;
  SELECT status INTO txt FROM mymeal.meals WHERE id = m3;
  IF txt <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 m3 came back without consent'; END IF; n := n + 1;
  SELECT status INTO txt FROM mymeal.meals WHERE id = m2;
  IF txt <> 'scheduled' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 m2 not back after cancel'; END IF; n := n + 1;

  -- ===== confirm the week (AC-PLN-20, 21, 24, 25) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_plans; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 cook saw an unconfirmed plan %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meals;      IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 cook saw unconfirmed meals %', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.meal_plans; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 support read plans %', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.meal_plans WHERE household_id = h1; IF c <> 4 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 operations plans %', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pb);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-20 confirmed with an unchecked meal'; END IF; n := n + 1;
  RESET ROLE;
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = mb1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pb);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-24 confirmed while a person had withdrawn consent'; END IF; n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, pc, 'given', 'v0');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pb);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 confirmed another household plan'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SELECT mymeal.confirm_plan(pb) INTO denied;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 confirm did not report a change'; END IF; n := n + 1;
  SELECT mymeal.confirm_plan(pb) INTO denied;
  IF denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-25 second confirm reported a change'; END IF; n := n + 1;
  RESET ROLE;
  SELECT status || ':' || (confirmed_by = cust1)::text INTO txt FROM mymeal.meal_plans WHERE id = pb;
  IF txt <> 'confirmed:true' THEN RAISE EXCEPTION 'FAIL AC-PLN-21 plan state %', txt; END IF; n := n + 1;

  -- the cook now sees the confirmed plan's meals, and only those; since 0067 the plan row itself and every write go through the cook functions
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_plans; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 cook read the plan table %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meals;      IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 cook meals after confirm %', c; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.meals SET recipe_id = r2 WHERE id = mb2; GET DIAGNOSTICS c = ROW_COUNT; denied := c = 0; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-31 cook changed a recipe'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== skipped meals stay skipped for the cook (AC-PLN-32) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.skip_meal(mb1);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN UPDATE mymeal.meals SET status = 'preparing' WHERE id = mb1; GET DIAGNOSTICS c = ROW_COUNT; denied := c = 0; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-32 cook prepared a skipped meal'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.meals SET status = 'skipped' WHERE id = mb2; GET DIAGNOSTICS c = ROW_COUNT; denied := c = 0; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-32 cook skipped a meal'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== portions (AC-PLN-13) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.set_portion(m2, p1, 1.5); n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.set_portion(m2, p1, 3);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-13 portion of 3 accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.set_portion(m2, pc, 1);
  EXCEPTION WHEN no_data_found THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-13 portion for someone who does not eat the meal'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.set_portion(mlate, p1, 1.2);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-14 portion changed after the cut-off'; END IF; n := n + 1;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.meal_swaps WHERE meal_id = m2 AND kind = 'portion' AND old_name = 'Dal' AND new_name = 'Dal';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-PLN-13 portion evidence %', c; END IF; n := n + 1;

  -- ===== swaps come only from server offers (AC-PLN-07, 10, 11, 23) =====
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, portions) VALUES (m2, r2, jsonb_build_object(p1::text, 1.2)) RETURNING id INTO offer;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(offer);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-10 used another household offer'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  PERFORM mymeal.choose_swap(offer); n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(offer);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-10 an offer was used twice'; END IF; n := n + 1;
  RESET ROLE;
  SELECT r.name || ':' || e.portion::text INTO txt FROM mymeal.meals m JOIN mymeal.recipes r ON r.id = m.recipe_id
    JOIN mymeal.meal_eaters e ON e.meal_id = m.id WHERE m.id = m2;
  IF txt <> 'Khichdi:1.2' THEN RAISE EXCEPTION 'FAIL AC-PLN-10 swap result %', txt; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meal_swaps WHERE meal_id = m2 AND kind = 'swap' AND old_name = 'Dal' AND new_name = 'Khichdi' AND engine_version = 'e2' AND actor_id = cust1;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-PLN-10 swap evidence %', c; END IF; n := n + 1;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, expires_at) VALUES (m3, r2, now() - interval '1 minute') RETURNING id INTO offer2;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (mlate, r2) RETURNING id INTO offer3;
  UPDATE mymeal.meals SET slot_date = today - 1 WHERE id = mlate;   -- a dish of today can be swapped until the visit starts (0130), so this one is of yesterday
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(offer2);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-10 an expired offer was used'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(offer3);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-51 swapped a meal of yesterday'; END IF; n := n + 1;
  RESET ROLE;
  UPDATE mymeal.meals SET slot_date = today WHERE id = mlate;

  -- ===== the evidence cannot be changed (AC-PLN-30) =====
  denied := false;
  BEGIN UPDATE mymeal.meal_swaps SET new_name = 'x';
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-30 swap evidence edited'; END IF; n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.meal_swaps;
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-30 swap evidence removed'; END IF; n := n + 1;
  denied := false;
  BEGIN TRUNCATE mymeal.meal_swaps;
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-30 swap evidence truncated'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_swaps; IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 owner sees % swaps', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.meal_swaps; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 other household sees swaps'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.service_pauses; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 other household sees pauses'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meal_eaters; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 other household sees eaters'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.service_pauses; IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-19 support cannot see pauses %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.meal_swaps; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-33 support read swaps'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== the dietitian gate (AC-PLN-22, 23, 28, 29) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pf);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-22 flagged plan confirmed without a review'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pf, cust1, 'approved');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-29 customer approved their own plan'; END IF; n := n + 1;
  RESET ROLE;
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pf, cust1, 'approved');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-29 reviewer reviewed their own household'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pf, diet, 'changes_requested');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-28 a review asking for changes needed no note'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pf, diet, 'changes_requested', 'More protein');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pf);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-22 changes requested but plan confirmed'; END IF; n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pf, diet, 'approved');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT mymeal.confirm_plan(pf) INTO denied;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-22 approved plan not confirmed'; END IF; n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, portions) VALUES (mf1, r2, jsonb_build_object(p1::text, 1, pc::text, 1)) RETURNING id INTO offer;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.choose_swap(offer); n := n + 1;
  RESET ROLE;
  SELECT status INTO txt FROM mymeal.meal_plans WHERE id = pf;
  IF txt <> 'pending_dietitian_review' THEN RAISE EXCEPTION 'FAIL AC-PLN-23 flagged plan stayed %', txt; END IF; n := n + 1;
  SELECT changed_after_confirm::text INTO txt FROM mymeal.meals WHERE id = mf1;
  IF txt <> 'true' THEN RAISE EXCEPTION 'FAIL AC-PLN-11 cook not marked for a change after confirm'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pf);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-23 stale approval let the plan through'; END IF; n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (mf1, r1) RETURNING id INTO offer2;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.choose_swap(offer2);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-23 swapped while waiting for a review'; END IF; n := n + 1;
  RESET ROLE;
  -- an approval must name the plan version the reviewer saw (a stale or missing version is refused)
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pf, diet, 'approved');
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-PLN-23 approval of an unseen plan version accepted'; END IF; n := n + 1;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at)
    SELECT pf, diet, 'approved', last_change_at FROM mymeal.meal_plans WHERE id = pf;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT mymeal.confirm_plan(pf) INTO denied;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-23 a new approval did not reopen Confirm'; END IF; n := n + 1;
  RESET ROLE;

  -- a rejected review closes the plan (AC-PLN-28)
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pr, diet, 'rejected', 'Not suitable');
  SELECT status INTO txt FROM mymeal.meal_plans WHERE id = pr;
  IF txt <> 'rejected' THEN RAISE EXCEPTION 'FAIL AC-PLN-28 rejected review left the plan %', txt; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.skip_meal(mr1);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-28 meal skipped on a rejected plan'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.confirm_plan(pr);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-28 rejected plan confirmed'; END IF; n := n + 1;
  RESET ROLE;

  -- AI monitoring can read the plans it reviews; other staff cannot write reviews
  PERFORM set_config('request.jwt.claims', json_build_object('sub', aiq, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_plans WHERE medical_flag; IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-26 ai_quality sees % flagged plans', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, reviewed_change_at)
    SELECT pf, ops, 'approved', last_change_at FROM mymeal.meal_plans WHERE id = pf;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-28 operations wrote a review'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== review follow-ups (migration 0012) =====
  DECLARE
    pd uuid := gen_random_uuid();  pe uuid := gen_random_uuid();  pn uuid := gen_random_uuid();  ph uuid := gen_random_uuid();
    pm uuid := gen_random_uuid();  pq uuid := gen_random_uuid();
    md uuid := gen_random_uuid();  me1 uuid := gen_random_uuid(); me2 uuid := gen_random_uuid(); me3 uuid := gen_random_uuid();
    mn uuid := gen_random_uuid();  mh uuid := gen_random_uuid();  mm uuid := gen_random_uuid();  mq uuid := gen_random_uuid();
    paused_e uuid; paused_q uuid; off_a uuid; off_b uuid; off_m uuid; ts timestamptz;
  BEGIN
    INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, open_unsafe_flags, engine_version, prompt_version) VALUES
      (pd, h1, today + 19, today + 19, 'validated', false, 0, 'e1', 'p1'),
      (pe, h1, today + 20, today + 22, 'validated', false, 0, 'e1', 'p1'),
      (pn, h1, today + 25, today + 25, 'validated', false, 0, 'e1', 'p1'),
      (ph, h1, today + 26, today + 26, 'validated', false, 1, 'e1', 'p1'),
      (pm, h1, today + 23, today + 23, 'validated', true, 0, 'e1', 'p1'),
      (pq, h1, today + 24, today + 24, 'validated', false, 0, 'e1', 'p1');
    INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
      (md, pd, r1, today + 19, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (me1, pe, r1, today + 20, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (me2, pe, r1, today + 21, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (me3, pe, r1, today + 22, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (mn, pn, r1, today + 25, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (mh, ph, r1, today + 26, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (mm, pm, r1, today + 23, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
      (mq, pq, r1, today + 24, 'lunch', 1, 'e1', 'p1', clock_timestamp());
    INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES
      (md, p1, 1), (me1, p1, 1), (me2, p1, 1), (me3, p1, 1), (me3, pc, 1), (mh, p1, 1), (mm, p1, 1), (mq, p1, 1);   -- mn has nobody
    INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pm, diet, 'approved');
    UPDATE mymeal.meal_plans SET status = 'in_progress' WHERE id = pm;   -- a medical plan that is already running

    -- nobody signed in writes plans directly, not even operations (an admin could clear the flag and confirm)
    PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN UPDATE mymeal.meal_plans SET medical_flag = false WHERE id = pf;
    EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-31 operations changed the medical flag directly'; END IF; n := n + 1;
    RESET ROLE;

    -- a reviewer cannot choose the time of a review
    INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, created_at) VALUES (pd, diet, 'approved', clock_timestamp() + interval '1 year');
    SELECT created_at INTO ts FROM mymeal.dietitian_reviews WHERE plan_id = pd;
    IF ts > clock_timestamp() THEN RAISE EXCEPTION 'FAIL AC-PLN-22 a review time was taken from the caller'; END IF; n := n + 1;

    -- confirm refuses a meal nobody eats, and an open safety flag
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.confirm_plan(pn);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%nobody%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-20 confirmed a meal with nobody assigned'; END IF; n := n + 1;
    denied := false;
    BEGIN PERFORM mymeal.confirm_plan(ph);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%safety flag%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-20 confirmed with an open safety flag'; END IF; n := n + 1;
    SELECT mymeal.confirm_plan(pd) INTO denied;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-21 a clean plan was not confirmed'; END IF; n := n + 1;

    -- a pause on a plan that is then rejected: cancelling the pause does not revive its meals
    SELECT mymeal.pause_service(h1, today + 24, today + 24) INTO c;
    IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 pause skipped %', c; END IF; n := n + 1;
    SELECT mymeal.pause_service(h1, today + 20, today + 20) INTO c;
    IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-16 second pause skipped %', c; END IF; n := n + 1;
    RESET ROLE;
    SELECT id INTO paused_q FROM mymeal.service_pauses WHERE household_id = h1 AND start_date = today + 24;
    SELECT id INTO paused_e FROM mymeal.service_pauses WHERE household_id = h1 AND start_date = today + 20;
    INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pq, diet, 'rejected', 'Not suitable');
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT mymeal.end_pause(paused_q, NULL) INTO c;
    IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 a meal on a rejected plan came back (%)', c; END IF; n := n + 1;
    RESET ROLE;

    -- health data changes after a safety check: offers, resuming and confirming all stop
    INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (me2, r2) RETURNING id INTO off_a;
    INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1, 'peanut', 'severe');
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.choose_swap(off_a);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%health information changed%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-10 an offer from before an allergy change was used'; END IF; n := n + 1;
    SELECT mymeal.end_pause(paused_e, NULL) INTO c;
    IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-17 a meal came back after an allergy change (%)', c; END IF; n := n + 1;
    denied := false;
    BEGIN PERFORM mymeal.confirm_plan(pe);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%health information changed%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-20 confirmed after an allergy change'; END IF; n := n + 1;
    RESET ROLE;
    SELECT status INTO txt FROM mymeal.meals WHERE id = me1;
    IF txt <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-PLN-17 meal state %', txt; END IF; n := n + 1;
    INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (me2, r2) RETURNING id INTO off_b;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM mymeal.choose_swap(off_b); n := n + 1;
    RESET ROLE;
    IF mymeal.meal_check_stale(me2) THEN RAISE EXCEPTION 'FAIL AC-PLN-10 a fresh offer left the meal marked stale'; END IF; n := n + 1;

    -- a running medical plan is not swapped or resized by the customer
    INSERT INTO mymeal.swap_offers (meal_id, recipe_id) VALUES (mm, r2) RETURNING id INTO off_m;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.choose_swap(off_m);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%has started%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-23 swapped a running medical plan'; END IF; n := n + 1;
    denied := false;
    BEGIN PERFORM mymeal.set_portion(mm, p1, 1.2);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%has started%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-23 resized a running medical plan'; END IF; n := n + 1;
    RESET ROLE;

    -- no consent, no portion change
    INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, pc, 'withdrawn', 'v0');
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.set_portion(me3, p1, 1.2);
    EXCEPTION WHEN check_violation THEN denied := SQLERRM LIKE '%consent%'; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-PLN-24 portion changed without consent'; END IF; n := n + 1;
    RESET ROLE;
  END;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

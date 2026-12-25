-- Spec 002: AC-RLS-01..09. Fixtures are created as the table owner; checks run as role "authenticated" with a fake JWT subject.
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  c int;
  rec record;
  denied boolean;
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  cook1 uuid := gen_random_uuid();  cook2 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid();    support uuid := gen_random_uuid();
  ai uuid := gen_random_uuid();     boss uuid := gen_random_uuid();
  diet uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  pl1 uuid := gen_random_uuid();    pl2 uuid := gen_random_uuid();   pl3 uuid := gen_random_uuid();  plh2 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid();     r2 uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();     m2 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid();     a2 uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1,cust2,cook1,cook2,ops,support,ai,boss,diet]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(cook1,'cook',NULL,'Cook1'),(cook2,'cook',NULL,'Cook2'),
    (ops,'admin','operations','Ops'),(support,'admin','support','Support'),(ai,'admin','ai_quality','AI'),
    (boss,'admin','super_admin','Boss'),(diet,'dietitian',NULL,'Diet') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  -- since spec 007 (migration 0013) only an approved cook can hold a home
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cook1,'Baner','approved',true),(cook2,'Aundh','approved',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Aundh');
  INSERT INTO mymeal.household_addresses (household_id, address_line) VALUES (h1,'12 Secret Road'),(h2,'9 Other Road');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder, conditions) VALUES (p1,h1,'Asha',true,ARRAY['diabetes']),(p2,h2,'Meera',true,'{}');
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1,'peanut','severe');
  INSERT INTO mymeal.nutrition_targets (profile_id, kcal, protein_g, carbs_g, fat_g, medical_flag, engine_version, prompt_version) VALUES (p1,1600,90,180,45,true,'e1','p1');
  INSERT INTO mymeal.food_preferences (profile_id, cuisines) VALUES (p1, ARRAY['maharashtrian']);
  INSERT INTO mymeal.recipes (id, name, special_prep, engine_version, prompt_version) VALUES (r1,'Paneer bhurji','Separate utensils, no shared oil','e1','p1'),(r2,'Dal palak',NULL,'e1','p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pl1,h1,current_date,current_date+6,'confirmed',false,'e1','p1'),
    (pl2,h1,current_date+7,current_date+13,'validated',true,'e1','p1'),
    (pl3,h1,current_date+14,current_date+20,'validated',true,'e1','p1'),
    (plh2,h2,current_date,current_date+6,'confirmed',false,'e1','p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version) VALUES
    (m1,pl1,r1,current_date,'lunch',3,'e1','p1'),(m2,plh2,r2,current_date,'dinner',2,'e1','p1');
  INSERT INTO mymeal.assignments (id, household_id, cook_id, plan_id, status) VALUES (a1,h1,cook1,pl1,'requested'),(a2,h2,cook2,plh2,'active');
  INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, gateway_ref) VALUES (s1,h1,'active','weekly','sub_ref_1');
  INSERT INTO mymeal.payments (subscription_id, amount_paise, status, gateway_ref) VALUES (s1,99900,'captured','pay_ref_1');

  -- ===== AC-RLS-01 customer sees only own household =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.households;                       IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 households %', c; END IF;
  SELECT count(*) INTO c FROM mymeal.health_profiles;                  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 profiles %', c; END IF;
  SELECT count(*) INTO c FROM mymeal.health_profiles WHERE household_id = h2;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 saw other household'; END IF;
  SELECT count(*) INTO c FROM mymeal.meal_plans;                       IF c <> 3 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 plans %', c; END IF;
  denied := false;
  BEGIN
    INSERT INTO mymeal.households (owner_id, name) VALUES (cust2, 'forged');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 created a household for someone else'; END IF;
  denied := false;
  BEGIN
    INSERT INTO mymeal.health_profiles (household_id, name) VALUES (h2, 'injected');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-01 wrote into another household'; END IF;
  INSERT INTO mymeal.health_profiles (household_id, name, relation) VALUES (h1, 'Rohan', 'child');
  RESET ROLE;
  n := n + 6;

  -- ===== AC-RLS-02 / 03 / 04 cook access =====
  -- a cook who was only asked reads none of the home's meals (0127); the job card tells them what they need
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meals; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 a cook only asked reads % meals', c; END IF;
  SELECT count(*) INTO c FROM mymeal.household_addresses; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-04 address visible before accept'; END IF;
  RESET ROLE;
  UPDATE mymeal.assignments SET status = 'accepted' WHERE id = a1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meals;     IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 cook1 meals %', c; END IF;
  SELECT count(*) INTO c FROM mymeal.meals WHERE id = m2;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 cook1 sees other meal'; END IF;
  SELECT count(*) INTO c FROM mymeal.recipes;   IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 cook1 recipes %', c; END IF;
  SELECT count(*) INTO c FROM mymeal.recipes WHERE special_prep IS NOT NULL;  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 special prep hidden'; END IF;
  SELECT count(*) INTO c FROM mymeal.households; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-04 cook1 reads the home row %', c; END IF;
  -- AC-RLS-03
  SELECT count(*) INTO c FROM mymeal.health_profiles;    IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-03 cook reads health_profiles'; END IF;
  SELECT count(*) INTO c FROM mymeal.nutrition_targets;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-03 cook reads targets'; END IF;
  SELECT count(*) INTO c FROM mymeal.allergies;          IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-03 cook reads allergies'; END IF;
  SELECT count(*) INTO c FROM mymeal.food_preferences;   IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-03 cook reads preferences'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.household_addresses; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-04 address hidden after accept'; END IF;
  SELECT count(*) INTO c FROM mymeal.household_addresses WHERE household_id = h2; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-04 other address'; END IF;
  RESET ROLE;
  -- a cancelled assignment ends access
  UPDATE mymeal.assignments SET status = 'cancelled' WHERE id = a1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meals; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 access after cancel'; END IF;
  RESET ROLE;
  -- since spec 007 a cancelled assignment cannot be revived, so the later checks use a fresh accepted one
  a1 := gen_random_uuid();
  INSERT INTO mymeal.assignments (id, household_id, cook_id, plan_id, status) VALUES (a1,h1,cook1,pl1,'accepted');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook2,'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meals WHERE id = m2; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 cook2 own meal'; END IF;
  SELECT count(*) INTO c FROM mymeal.meals WHERE id = m1; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-02 cook2 sees cook1 meal'; END IF;
  RESET ROLE;
  n := n + 14;

  -- ===== AC-RLS-05 only admins assign; customers can only file change requests =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN UPDATE mymeal.assignments SET status = 'active' WHERE id = a1; GET DIAGNOSTICS c = ROW_COUNT; IF c = 0 THEN denied := true; END IF;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-05 cook edited assignment'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h1, cook2, 'requested');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-05 customer inserted assignment'; END IF;
  denied := false;
  BEGIN UPDATE mymeal.assignments SET cook_id = cook2 WHERE id = a1; GET DIAGNOSTICS c = ROW_COUNT; IF c = 0 THEN denied := true; END IF;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-05 customer reassigned a cook'; END IF;
  INSERT INTO mymeal.change_requests (household_id, requested_by, reason) VALUES (h1, cust1, 'Prefer a different cook');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  -- since 0127 staff book through the functions only, which write the audit log
  denied := false;
  BEGIN INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status) VALUES (h1, cook2, pl1, 'requested');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-05 an admin booked a cook without the audit log'; END IF;
  SELECT count(*) INTO c FROM mymeal.change_requests; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-05 admin cannot see change request'; END IF;
  RESET ROLE;
  n := n + 5;

  -- ===== AC-RLS-09 dietitian gate (runs before any approval exists) =====
  denied := false;
  BEGIN UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = pl2;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-09 medical plan confirmed without review'; END IF;
  denied := false;
  BEGIN INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status) VALUES (h1, cook2, pl3, 'requested');
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-09 assignment created from unreviewed medical plan'; END IF;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pl2, diet, 'rejected', 'Not suitable');
  denied := false;
  BEGIN UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = pl2;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-09 rejected review let the plan through'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision) VALUES (pl2, cust1, 'approved');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-09 customer approved own plan'; END IF;
  -- dietitian approves (also AC-RLS-07: dietitian can read flagged plans and write reviews)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.meal_plans WHERE medical_flag; IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-07 dietitian sees % flagged plans', c; END IF;
  -- since 0127 a decision is written by the review function only, not into the table
  denied := false;
  BEGIN INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pl2, diet, 'approved', 'ok');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-09 a review was written past the function'; END IF;
  INSERT INTO mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes) VALUES (pl2, diet, 'approved', 'ok');
  UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = pl2;
  INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status) VALUES (h1, cook2, pl2, 'requested');
  n := n + 7;

  -- ===== AC-RLS-07 payments are not visible to dietitian or AI quality =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.payments;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-07 dietitian reads payments'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ai, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.payments;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-07 ai_quality reads payments'; END IF;
  SELECT count(*) INTO c FROM mymeal.meal_plans WHERE medical_flag; IF c <> 2 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-07 ai_quality flagged plans %', c; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.payments;  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-07 operations cannot read payments'; END IF;
  RESET ROLE;
  n := n + 4;

  -- ===== AC-RLS-06 / 08 health profiles only through the audited function =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.health_profiles;  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-06 admin reads table directly'; END IF;
  SELECT * INTO rec FROM mymeal.read_health_profile(p1, 'Support ticket 4411');
  IF rec.name <> 'Asha' THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-06 function returned wrong row'; END IF;
  denied := false;
  BEGIN PERFORM * FROM mymeal.read_health_profile(p1, '   ');
  EXCEPTION WHEN OTHERS THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-06 blank reason accepted'; END IF;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss AND subject_profile_id = p1 AND reason = 'Support ticket 4411' AND actor_role = 'super_admin';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-RLS-06 audit row missing (%)', c; END IF;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-RLS-06 blank-reason call was logged as a success'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ai, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM * FROM mymeal.read_health_profile(p1, 'Plan review');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM * FROM mymeal.read_health_profile(p1, 'Dietitian review');
  RESET ROLE;
  n := n + 6;

  -- AC-RLS-08 support and operations cannot read health profiles; customers and cooks cannot use the function
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.health_profiles; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-RLS-08 support reads profiles'; END IF;
  denied := false;
  BEGIN PERFORM * FROM mymeal.read_health_profile(p1, 'curious');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-08 support used the function'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM * FROM mymeal.read_health_profile(p1, 'curious');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-08 operations used the function'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cook1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM * FROM mymeal.read_health_profile(p1, 'curious');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-08 cook used the function'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM * FROM mymeal.read_health_profile(p1, 'curious');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-RLS-08 customer used the staff function'; END IF;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id IN (support, ops, cook1, cust1);
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-RLS-08 denied reads must not look like successful reads'; END IF;
  n := n + 6;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

-- Spec 002: AC-DB-01..08, AC-DB-10. One DO block; ends by raising so every fixture rolls back.
-- Expected result: ERROR "PASSED <n> assertions". Anything starting "FAIL" is a broken acceptance criterion.
DO $t$
DECLARE
  n int := 0;
  tbl text;
  c int;
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  hh uuid := gen_random_uuid();
  pr uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();
BEGIN
  -- AC-DB-01 every table exists
  FOREACH tbl IN ARRAY ARRAY['users','health_profiles','allergies','nutrition_targets','food_preferences','fasting_days',
    'member_meals','households','household_addresses','ingredients','recipes','recipe_ingredients','meal_plans','meals',
    'dietitian_reviews','validation_log','cook_profiles','availability','assignments','change_requests','meal_status_events',
    'consumption_logs','subscriptions','payments','invoices','notifications','audit_log'] LOOP
    IF to_regclass('mymeal.' || tbl) IS NULL THEN RAISE EXCEPTION 'FAIL AC-DB-01 missing table mymeal.%', tbl; END IF;
    n := n + 1;
  END LOOP;

  INSERT INTO auth.users (id, email) VALUES (u1, u1 || '@t.test'), (u2, u2 || '@t.test');

  -- AC-DB-02 roles
  BEGIN
    INSERT INTO mymeal.users (id, role, full_name) VALUES (u1, 'hacker', 'x');
    RAISE EXCEPTION 'FAIL AC-DB-02 bad role accepted';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (u1, 'customer', 'super_admin', 'x');
    RAISE EXCEPTION 'FAIL AC-DB-02 admin_role allowed on a customer';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (u1, 'admin', 'janitor', 'x');
    RAISE EXCEPTION 'FAIL AC-DB-02 bad admin_role accepted';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (u1, 'customer', 'Cust') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (u2, 'admin', 'operations', 'Ops') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  n := n + 1;

  -- AC-DB-03 one health profile per person, with consent record
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (hh, u1, 'Test family', 'Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder, consent_at, consent_version)
    VALUES (pr, hh, 'Asha', true, now(), 'v1');
  INSERT INTO mymeal.health_profiles (household_id, name, relation, is_account_holder)
    VALUES (hh, 'Rohan', 'child', false);
  SELECT count(*) INTO c FROM mymeal.health_profiles WHERE household_id = hh;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-DB-03 expected 2 profiles, got %', c; END IF;
  n := n + 1;

  -- AC-DB-04 ingredient allergen declaration
  INSERT INTO mymeal.ingredients (id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, fibre_per_100g, allergens, dataset)
    VALUES ('t_undeclared', 'undeclared', 1, 1, 1, 1, 1, NULL, 'test');
  BEGIN
    INSERT INTO mymeal.ingredients (id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, fibre_per_100g, allergens, dataset)
      VALUES ('t_blank', 'blank', 1, 1, 1, 1, 1, ARRAY[''], 'test');
    RAISE EXCEPTION 'FAIL AC-DB-04 empty allergen tag accepted';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;

  -- AC-DB-05 lifecycle states
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, engine_version, prompt_version)
    VALUES (pl, hh, current_date, current_date + 6, 'e1', 'p1');
  BEGIN
    UPDATE mymeal.meal_plans SET status = 'bogus' WHERE id = pl;
    RAISE EXCEPTION 'FAIL AC-DB-05 bad plan status';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.assignments (household_id, status) VALUES (hh, 'bogus');
    RAISE EXCEPTION 'FAIL AC-DB-05 bad assignment status';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.subscriptions (household_id, status, plan_kind) VALUES (hh, 'bogus', 'weekly');
    RAISE EXCEPTION 'FAIL AC-DB-05 bad subscription status';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.meals (plan_id, slot_date, slot, status, servings, engine_version, prompt_version)
      VALUES (pl, current_date, 'lunch', 'bogus', 2, 'e1', 'p1');
    RAISE EXCEPTION 'FAIL AC-DB-05 bad meal status';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  INSERT INTO mymeal.assignments (household_id) VALUES (hh);  -- default needs_assignment
  IF (SELECT status FROM mymeal.assignments WHERE household_id = hh) <> 'needs_assignment' THEN
    RAISE EXCEPTION 'FAIL AC-DB-05 default assignment status'; END IF;
  n := n + 1;

  -- AC-DB-06 engine and prompt version columns
  FOREACH tbl IN ARRAY ARRAY['nutrition_targets','meal_plans','meals'] LOOP
    SELECT count(*) INTO c FROM information_schema.columns
      WHERE table_schema = 'mymeal' AND table_name = tbl AND column_name IN ('engine_version', 'prompt_version');
    IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-DB-06 % lacks engine/prompt version', tbl; END IF;
    n := n + 1;
  END LOOP;

  -- AC-DB-07 consumption log source and unconfirmed meals
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version)
    VALUES (u1, pl, current_date, 'lunch', 2, 'e1', 'p1');
  BEGIN
    INSERT INTO mymeal.consumption_logs (meal_id, profile_id, outcome, source) VALUES (u1, pr, 'full', 'guess');
    RAISE EXCEPTION 'FAIL AC-DB-07 bad source';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.consumption_logs (meal_id, profile_id, outcome, source, kcal) VALUES (u1, pr, 'unconfirmed', 'verified', 300);
    RAISE EXCEPTION 'FAIL AC-DB-07 unconfirmed meal carries intake';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  INSERT INTO mymeal.consumption_logs (meal_id, profile_id, outcome, source) VALUES (u1, pr, 'unconfirmed', 'verified');
  n := n + 1;

  -- AC-DB-08 gateway references only
  SELECT count(*) INTO c FROM information_schema.columns
    WHERE table_schema = 'mymeal' AND table_name IN ('payments', 'invoices')
      AND column_name ~* '(card|upi|cvv|pan_|account_number|ifsc)';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-DB-08 % card-like columns', c; END IF;
  SELECT count(*) INTO c FROM information_schema.columns
    WHERE table_schema = 'mymeal' AND table_name IN ('payments', 'invoices') AND column_name = 'gateway_ref';
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-DB-08 gateway_ref missing'; END IF;
  n := n + 1;

  -- AC-DB-10 nothing from this spec lives in public
  SELECT count(*) INTO c FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('users','health_profiles','allergies','nutrition_targets','food_preferences',
      'fasting_days','member_meals','households','household_addresses','ingredients','recipes','recipe_ingredients','meal_plans',
      'meals','dietitian_reviews','validation_log','cook_profiles','availability','assignments','change_requests',
      'meal_status_events','consumption_logs','subscriptions','payments','invoices','notifications','audit_log');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-DB-10 % of the spec tables were created in public', c; END IF;
  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

-- Spec 004: AC-ONB-17 for a person who gave an age instead of a date of birth (the date of birth wins when both are there).
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  denied boolean;
  cust uuid := gen_random_uuid();  ops uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();
  grown uuid := gen_random_uuid();  kid uuid := gen_random_uuid();  other uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'Cust'), (ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust, 'TEST home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES
    (grown, h1, 'TEST grown', 'self', true), (kid, h1, 'TEST kid', 'child', false);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, grown, 'given', 'v0'), (h1, kid, 'given', 'v0');

  -- ===== a typed age is checked like a date of birth =====
  denied := false;
  BEGIN INSERT INTO mymeal.health_profiles (id, household_id, name, age_years, goal) VALUES (other, h1, 'TEST new', 10, 'lose');
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was inserted with a weight-loss goal'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET age_years = 17, goal = 'gain' WHERE id = kid;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was given a weight-gain goal'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET age_years = 8, goal = 'maintain' WHERE id = kid;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was given a maintain goal'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET age_years = 8, goal = 'healthy_growth' WHERE id = kid;   n := n + 1;
  UPDATE mymeal.health_profiles SET age_years = 18, goal = 'lose' WHERE id = grown;          n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET goal = 'healthy_growth' WHERE id = grown;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 an adult was given healthy growth'; END IF; n := n + 1;
  -- changing only the age is checked too
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET age_years = 15 WHERE id = grown;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 an age was lowered to a child under a weight-loss goal'; END IF; n := n + 1;

  -- ===== the admin paths =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(kid, 'test', '{"goal": "lose"}'::jsonb);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-17 admin_edit_member gave a child a weight-loss goal'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_save_member(kid, 'test', '{"goal": "gain"}'::jsonb, '{}', '{}', '{}', '{}', '{}', '{}', NULL);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-17 admin_save_member gave a child a weight-gain goal'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== the date of birth wins over the typed age =====
  UPDATE mymeal.health_profiles SET birth_date = current_date - interval '30 years', age_years = 10, goal = 'maintain' WHERE id = grown; n := n + 1;
  UPDATE mymeal.health_profiles SET age_years = 9 WHERE id = grown;                          n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET birth_date = current_date - interval '8 years', age_years = 30, goal = 'lose' WHERE id = kid;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a typed adult age overrode a child date of birth'; END IF; n := n + 1;
  -- taking the date of birth away leaves the typed age, which must then fit the goal
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET birth_date = NULL WHERE id = grown;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 removing the date of birth left a child on an adult goal'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

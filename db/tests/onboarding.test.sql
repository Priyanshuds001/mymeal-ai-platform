-- Spec 004: AC-ONB-08, 09, 10, 13, 17, 25, 27, 29..32 (database side). Fixtures are created as the table owner; checks run as role "authenticated".
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  c int;
  w numeric;
  txt text;
  denied boolean;
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid();    support uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();   diet uuid := gen_random_uuid();   aiq uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     pc uuid := gen_random_uuid();   p2 uuid := gen_random_uuid();
  al uuid;  al2 uuid;  al3 uuid;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, ops, support, boss, diet, aiq]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(ops,'admin','operations','Ops'),
    (support,'admin','support','Support'),(boss,'admin','super_admin','Boss'),(diet,'dietitian',NULL,'Diet'),(aiq,'admin','ai_quality','AIQ')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust1, 'Kulkarni'), (h2, cust2, 'Sharma');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES
    (p1, h1, 'Asha', 'self', true), (pc, h1, 'Aarav', 'child', false), (p2, h2, 'Meera', 'self', true);
  INSERT INTO mymeal.household_preferences (household_id) VALUES (h1), (h2);

  -- ===== AC-ONB-09 consent records: the customer records their own, nobody edits or deletes =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1, p1, 'given', 'v0', cust1);
  n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h2, p2, 'given', 'v0', cust1);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 recorded consent for another household'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1, pc, 'given', 'v0', cust2);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 recorded consent in someone else name'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1, p2, 'given', 'v0', cust1);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 consent for a profile of another household'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.consent_records SET action = 'withdrawn' WHERE profile_id = p1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 customer edited a consent record'; END IF; n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.consent_records WHERE profile_id = p1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 customer deleted a consent record'; END IF; n := n + 1;
  RESET ROLE;

  denied := false;
  BEGIN UPDATE mymeal.consent_records SET action = 'withdrawn' WHERE profile_id = p1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-09 owner edited a consent record'; END IF; n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.consent_records WHERE profile_id = p1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-09 owner deleted a consent record'; END IF; n := n + 1;
  denied := false;
  BEGIN TRUNCATE mymeal.consent_records;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-09 owner truncated consent records'; END IF; n := n + 1;

  -- reads: own household only; super admin may read; other staff may not
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM mymeal.consent_records; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 saw another household consent %', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.consent_records; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 operations read consent %', c; END IF; n := n + 1;
  -- AC-ONB-31: an admin cannot record consent for a customer
  denied := false;
  BEGIN INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1, pc, 'given', 'v0', ops);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-31 admin recorded consent for a customer'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.consent_records; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-09 super admin read consent %', c; END IF; n := n + 1;
  RESET ROLE;

  -- ===== AC-ONB-10 the newest record wins =====
  IF NOT mymeal.has_consent(p1) THEN RAISE EXCEPTION 'FAIL AC-ONB-10 given not seen'; END IF; n := n + 1;
  IF mymeal.has_consent(pc) THEN RAISE EXCEPTION 'FAIL AC-ONB-10 consent assumed'; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, p1, 'withdrawn', 'v0');
  IF mymeal.has_consent(p1) THEN RAISE EXCEPTION 'FAIL AC-ONB-10 withdrawn not seen'; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, p1, 'given', 'v0');
  IF NOT mymeal.has_consent(p1) THEN RAISE EXCEPTION 'FAIL AC-ONB-10 given again not seen'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.profile_changes WHERE profile_id = p1 AND field = 'consent' AND effect = 'now';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-10 withdrawal not logged %', c; END IF; n := n + 1;
  -- consent state is private to the household and staff
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF mymeal.has_consent(p1) THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-10 another household read consent state'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  IF NOT mymeal.has_consent(p1) THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-10 owner could not read consent state'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== AC-ONB-08 no health data without consent, on the customer path =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET height_cm = 128 WHERE id = pc;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-08 saved health data without consent'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.allergies (profile_id, allergen) VALUES (pc, 'peanut');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-08 saved an allergy without consent'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.health_profiles (household_id, name, height_cm) VALUES (h1, 'New person', 150);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-08 created a person with health data and no consent'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET name = 'Aarav S' WHERE id = pc;                       n := n + 1;   -- a name needs no consent
  INSERT INTO mymeal.health_profiles (household_id, name, relation) VALUES (h1, 'Shell', 'other'); n := n + 1;
  UPDATE mymeal.health_profiles SET height_cm = 165, weight_kg = 68, sex = 'female', birth_date = date '1992-03-10', goal = 'lose'
    WHERE id = p1;                                                                         n := n + 1;   -- p1 has consent
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1, 'peanut', 'severe'); n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, pc, 'given', 'v0');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE mymeal.health_profiles SET height_cm = 128, weight_kg = 26 WHERE id = pc;          n := n + 1;
  INSERT INTO mymeal.allergies (profile_id, allergen) VALUES (pc, 'sesame');                n := n + 1;
  RESET ROLE;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, pc, 'withdrawn', 'v0');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET weight_kg = 27 WHERE id = pc;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-10 saved health data after consent was withdrawn'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET name = 'Aarav' WHERE id = pc;                           n := n + 1;   -- a name still can change
  RESET ROLE;

  -- ===== AC-ONB-17 goals by age, for everyone =====
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET birth_date = current_date - interval '8 years', goal = 'lose' WHERE id = pc;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was given a weight-loss goal'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET birth_date = current_date - interval '8 years', goal = 'gain' WHERE id = pc;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was given a weight-gain goal'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET birth_date = current_date - interval '8 years', goal = 'healthy_growth' WHERE id = pc; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET goal = 'healthy_growth' WHERE id = p1;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 an adult was given healthy growth'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET goal = 'maintain' WHERE id = p1;                       n := n + 1;

  -- ===== AC-ONB-27 change log: field names only, append-only =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id) VALUES (h1, p1, 'weight_kg', 'next_plan', 'health', cust1); n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id) VALUES (h1, p1, 'weight_kg', 'next_plan', 'health', cust2);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 logged a change in someone else name'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id) VALUES (h1, p2, 'weight_kg', 'next_plan', 'health', cust1);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 logged a change for another household person'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.profile_changes SET field = 'x';
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 customer edited the change log'; END IF; n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.profile_changes;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 customer deleted from the change log'; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.profile_changes WHERE field = 'weight_kg'; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 owner sees % changes', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.profile_changes; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 other household sees changes'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.profile_changes; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-27 operations read the change log'; END IF; n := n + 1;
  RESET ROLE;
  denied := false;
  BEGIN DELETE FROM mymeal.profile_changes;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-27 owner deleted from the change log'; END IF; n := n + 1;

  -- ===== AC-ONB-25 fasting calendar: everyone signed in reads, operations and super admin write =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO mymeal.fasting_calendar (festival, on_date) VALUES ('Ekadashi', current_date + 5); n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.fasting_calendar (festival, on_date) VALUES ('Ekadashi', current_date + 5);
  EXCEPTION WHEN unique_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-25 duplicate calendar entry accepted'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.fasting_calendar; IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-25 customer cannot read the calendar'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.fasting_calendar (festival, on_date) VALUES ('Navratri', current_date + 9);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-25 customer edited the calendar'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN INSERT INTO mymeal.fasting_calendar (festival, on_date) VALUES ('Navratri', current_date + 9);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-25 support edited the calendar'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== AC-ONB-29, 32 home fields =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE mymeal.households SET whatsapp = '+919876543210' WHERE id = h1; n := n + 1;
  UPDATE mymeal.household_preferences SET food_rules = ARRAY['no onion', 'veg on Thursday'] WHERE household_id = h1; n := n + 1;
  UPDATE mymeal.households SET whatsapp = NULL WHERE id = h1;                                                              n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.households SET whatsapp = '9876543210' WHERE id = h1;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-32 number without +91 accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.households SET whatsapp = '+911234567890' WHERE id = h1;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-32 number starting with 1 accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.household_preferences SET ai_menus_need_approval = false WHERE household_id = h1;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 customer turned off menu approval'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.household_preferences (household_id, ai_menus_need_approval) VALUES (h1, false);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 customer created a home with approval off'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  UPDATE mymeal.household_preferences SET ai_menus_need_approval = false, planner_notes = 'prefers early lunch' WHERE household_id = h1; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.household_preferences; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 support read home notes %', c; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', aiq, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO c FROM mymeal.household_preferences; IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 ai_quality read home notes %', c; END IF; n := n + 1;
  RESET ROLE;
  SELECT ai_menus_need_approval::text INTO txt FROM mymeal.household_preferences WHERE household_id = h1;
  IF txt <> 'false' THEN RAISE EXCEPTION 'FAIL AC-ONB-29 operations could not change menu approval'; END IF; n := n + 1;

  -- ===== AC-ONB-30, 31 audited admin edit =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.admin_edit_member(p1, 'customer phoned with a new weight', '{"weight_kg": 66}'::jsonb); n := n + 1;
  RESET ROLE;
  SELECT weight_kg INTO w FROM mymeal.health_profiles WHERE id = p1;
  IF w <> 66 THEN RAISE EXCEPTION 'FAIL AC-ONB-30 weight not changed: %', w; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.profile_changes WHERE profile_id = p1 AND field = 'weight_kg' AND actor_id = ops;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-30 change not logged %', c; END IF; n := n + 1;
  SELECT count(*), max(details::text) INTO c, txt FROM mymeal.audit_log WHERE action = 'admin_edit_member' AND subject_profile_id = p1 AND actor_id = ops AND reason = 'customer phoned with a new weight';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-30 audit row missing %', c; END IF; n := n + 1;
  IF txt LIKE '%66%' OR txt NOT LIKE '%weight_kg%' THEN RAISE EXCEPTION 'FAIL AC-ONB-30 audit details %', txt; END IF; n := n + 1;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.admin_edit_member(p1, 'same value again', '{"weight_kg": 66}'::jsonb); n := n + 1;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.profile_changes WHERE profile_id = p1 AND field = 'weight_kg' AND actor_id = ops;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-30 a change that did not happen was logged %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'admin_edit_member' AND subject_profile_id = p1 AND reason = 'same value again';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ONB-30 audit row for a no-op edit'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"name": "  "}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 blank name accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"height_cm": 5000}'::jsonb);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 absurd height accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, '  ', '{"weight_kg": 65}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 edit without a reason'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"conditions": ["x"]}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 edit of a field outside the list'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 empty edit accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p2, 'test', '{"weight_kg": 60}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-31 edit with no consent on record'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(gen_random_uuid(), 'test', '{"weight_kg": 60}'::jsonb);
  EXCEPTION WHEN no_data_found THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-30 edit of an unknown person'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"goal": "healthy_growth"}'::jsonb);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-17 admin gave an adult healthy growth'; END IF; n := n + 1;
  -- support, clinical roles and customers may not use it
  PERFORM set_config('request.jwt.claims', json_build_object('sub', support, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"weight_kg": 60}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 support edited a member'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"weight_kg": 60}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 dietitian edited a member'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.admin_edit_member(p1, 'test', '{"weight_kg": 60}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-29 customer used the admin edit'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== AC-ONB-13 a customer cannot classify their own allergy; a clinician maps typed ones =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity, typed, confirmed) VALUES (p1, 'dragonfruit', 'moderate', true, true);
  n := n + 1;
  SELECT id, confirmed::text INTO al2, txt FROM mymeal.allergies WHERE profile_id = p1 AND allergen = 'dragonfruit';
  IF txt <> 'false' THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 customer confirmed their own typed allergy'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.allergies SET confirmed = true WHERE id = al2;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 customer confirmed by update'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.allergies SET typed = false WHERE id = al2;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 customer changed typed flag'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.allergies (profile_id, allergen, typed) VALUES (p1, 'peanutt', false);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 unknown tag accepted as a mapped allergy'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.allergies (profile_id, allergen, typed) VALUES (p1, 'Peanuts', false);
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 a label was accepted as a tag'; END IF; n := n + 1;
  INSERT INTO mymeal.allergies (profile_id, allergen, typed) VALUES (p1, 'milk', false); n := n + 1;
  RESET ROLE;

  INSERT INTO mymeal.allergies (profile_id, allergen, severity, typed, confirmed) VALUES (p1, 'kiwi', 'moderate', true, false) RETURNING id INTO al;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity, typed, confirmed) VALUES (p2, 'mango', 'mild', true, false) RETURNING id INTO al3;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY['tree_nut'], 'checked with the customer');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 operations mapped an allergy'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', aiq, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY['tree_nut'], 'checked with the customer');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 ai_quality mapped an allergy'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY['tree_nut'], '');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 mapped without a reason'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY['peanutt'], 'typo');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 mapped to an unknown tag'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY[]::text[], 'nothing');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 mapped to no tag'; END IF; n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al3, ARRAY['fish'], 'no consent for this person');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 mapped for a person with no consent'; END IF; n := n + 1;
  PERFORM mymeal.admin_map_allergy(al, ARRAY['tree_nut', 'Peanut'], 'checked with the customer'); n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.admin_map_allergy(al, ARRAY['tree_nut'], 'again');
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-13 mapped twice'; END IF; n := n + 1;
  RESET ROLE;
  SELECT allergen || ':' || confirmed::text || ':' || typed_text INTO txt FROM mymeal.allergies WHERE id = al;
  IF txt <> 'tree_nut:true:kiwi' THEN RAISE EXCEPTION 'FAIL AC-ONB-13 allergy not mapped: %', txt; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.allergies WHERE profile_id = p1 AND allergen = 'peanut' AND typed_text = 'kiwi' AND confirmed AND typed;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-13 second tag not added %', c; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'admin_map_allergy' AND actor_id = diet AND subject_profile_id = p1;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-13 audit row missing %', c; END IF; n := n + 1;

  -- ===== review: consent guard on food preferences and fasting days =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO mymeal.food_preferences (profile_id, cuisines) VALUES (p1, ARRAY['maharashtrian']); n := n + 1;
  INSERT INTO mymeal.fasting_days (profile_id, kind, weekday, fasting_type) VALUES (p1, 'weekday', 1, 'upvas_food'); n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.food_preferences (profile_id, cuisines) VALUES (pc, ARRAY['gujarati']);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-08 food preferences saved without consent'; END IF; n := n + 1;
  denied := false;
  BEGIN INSERT INTO mymeal.fasting_days (profile_id, kind, weekday, fasting_type) VALUES (pc, 'weekday', 2, 'upvas_food');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-ONB-08 fasting saved without consent'; END IF; n := n + 1;
  RESET ROLE;

  -- ===== review: ages, ranges, evidence timestamps =====
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET goal = 'maintain' WHERE id = pc;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a child was given maintain'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET birth_date = current_date + 30 WHERE id = p1;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-17 a future birth date was accepted'; END IF; n := n + 1;
  denied := false;
  BEGIN UPDATE mymeal.health_profiles SET height_cm = 5000 WHERE id = p1;
  EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ONB-01 absurd height accepted'; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, created_at) VALUES (h1, pc, 'given', 'v-time', timestamptz '2000-01-01');
  SELECT count(*) INTO c FROM mymeal.consent_records WHERE profile_id = pc AND version = 'v-time' AND created_at = now();
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-09 consent time is client-controlled'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

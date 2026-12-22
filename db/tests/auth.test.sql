-- Spec 003: AC-AUTH-06, 07, 09, 10, 12..14, 15..28 and the throttle. Needs migrations 0001..0006.
-- One DO block. A failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
-- Roles are simulated with a fake JWT (request.jwt.claims) plus SET LOCAL ROLE, as in rls.test.sql.
DO $t$
DECLARE
  n int := 0;
  c int;
  t text;
  j jsonb;  j2 jsonb;
  ts timestamptz;  ts2 timestamptz;
  denied boolean;
  got boolean;  want boolean;
  rec record;  who record;
  c1 uuid := gen_random_uuid();     atk1 uuid := gen_random_uuid();  atk2 uuid := gen_random_uuid();  atk3 uuid := gen_random_uuid();
  cookU uuid := gen_random_uuid();  cook2 uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();   ops uuid := gen_random_uuid();   ops2 uuid := gen_random_uuid();
  sup uuid := gen_random_uuid();    ai uuid := gen_random_uuid();    diet uuid := gen_random_uuid();
  late uuid := gen_random_uuid();   rando uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     p1 uuid := gen_random_uuid();
BEGIN
  -- ===== AC-AUTH-06 first sign-in creates a customer row =====
  INSERT INTO auth.users (id, phone, raw_user_meta_data) VALUES (c1, '919876500001', '{"full_name":"Asha K"}');
  SELECT count(*) INTO c FROM mymeal.users WHERE id = c1 AND role = 'customer' AND full_name = 'Asha K' AND phone = '919876500001' AND active;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-06 customer row not created'; END IF;  n := n + 1;
  SELECT language INTO t FROM mymeal.users WHERE id = c1;
  IF t <> 'en' THEN RAISE EXCEPTION 'FAIL AC-AUTH-21 default language %', t; END IF;  n := n + 1;

  -- ===== AC-AUTH-07 client-set metadata never decides the role =====
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (atk1, 'atk1@t.test', '{"role":"admin","admin_role":"super_admin"}');
  INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES (atk2, 'atk2@t.test', '{"role":"admin","admin_role":"super_admin"}', '{"role":"cook"}');
  INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES (atk3, 'atk3@t.test', '{"role":"dietitian"}');
  SELECT count(*) INTO c FROM mymeal.users WHERE id IN (atk1, atk2, atk3) AND role = 'customer' AND admin_role IS NULL;
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL AC-AUTH-07 metadata chose a role (% customers of 3)', c; END IF;  n := n + 1;

  -- ===== AC-AUTH-10 only server-set app_metadata makes a cook =====
  INSERT INTO auth.users (id, phone, raw_app_meta_data) VALUES (cookU, '919876500002', '{"role":"cook"}');
  INSERT INTO auth.users (id, phone, raw_app_meta_data) VALUES (cook2, '919876500003', '{"role":"cook"}');
  SELECT count(*) INTO c FROM mymeal.users WHERE id IN (cookU, cook2) AND role = 'cook';
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-AUTH-10 cooks not created'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id IN (cookU, cook2);
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-10 a cook profile appeared by itself'; END IF;  n := n + 1;

  -- ===== AC-AUTH-22 / 23 staff become admins only through an invite and a confirmed email =====
  INSERT INTO mymeal.staff_invites (email, admin_role) VALUES ('boss@t.test', 'super_admin'), ('ops@t.test', 'operations'), ('ops2@t.test', 'operations'),
    ('sup@t.test', 'support'), ('ai@t.test', 'ai_quality');
  INSERT INTO mymeal.staff_invites (email, admin_role, expires_at) VALUES ('late@t.test', 'support', now() - interval '1 day');
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (boss, 'Boss@T.test', now());                    -- case differs, confirmed
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (ops, 'ops@t.test', NULL);                       -- not confirmed yet
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (ops2, 'ops2@t.test', now());
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (sup, 'sup@t.test', now());
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (ai, 'ai@t.test', now());
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (late, 'late@t.test', now());                    -- invite expired
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (rando, 'rando@t.test', now());                  -- never invited
  SELECT count(*) INTO c FROM mymeal.users WHERE (id, role, admin_role) IN ((boss,'admin','super_admin'), (ops2,'admin','operations'), (sup,'admin','support'), (ai,'admin','ai_quality'));
  IF c <> 4 THEN RAISE EXCEPTION 'FAIL AC-AUTH-23 invited staff not made admins (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.users WHERE id IN (ops, late, rando) AND role = 'customer';
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL AC-AUTH-23 unconfirmed, expired or uninvited email became staff (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.staff_invites WHERE email = 'ops@t.test' AND used_at IS NULL;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-23 invite used before the email was confirmed'; END IF;  n := n + 1;
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = ops;                                               -- the emailed link is clicked
  SELECT count(*) INTO c FROM mymeal.users WHERE id = ops AND role = 'admin' AND admin_role = 'operations';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-23 confirming the email did not apply the invite'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.staff_invites WHERE used_at IS NOT NULL;
  IF c <> 5 THEN RAISE EXCEPTION 'FAIL AC-AUTH-23 used invites %', c; END IF;  n := n + 1;
  -- the dietitian is set up by the server, not by any sign-in
  INSERT INTO auth.users (id, email) VALUES (diet, 'diet@t.test');
  UPDATE mymeal.users SET role = 'dietitian' WHERE id = diet;
  INSERT INTO auth.users (id, email) VALUES (other, 'other@t.test');

  -- fixtures for the switch-off tests
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1, c1, 'Kulkarni', 'Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder) VALUES (p1, h1, 'Asha', true);
  -- since spec 007 (migration 0013) only an approved cook can hold a home
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (cookU, 'Baner', 'approved', true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h1, cookU, 'active');

  -- ===== AC-AUTH-09 / 21 a customer edits only their own name and language =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE mymeal.users SET full_name = 'Asha Kulkarni', language = 'hi' WHERE id = c1;
  GET DIAGNOSTICS c = ROW_COUNT;
  IF c <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-09 customer could not edit own name and language'; END IF;  n := n + 1;
  UPDATE mymeal.users SET full_name = 'hacked' WHERE id = other;
  GET DIAGNOSTICS c = ROW_COUNT;
  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-09 customer edited someone else'; END IF;  n := n + 1;
  FOREACH t IN ARRAY ARRAY['role = ''admin''', 'role = ''admin'', admin_role = ''super_admin''', 'admin_role = ''super_admin''', 'active = false', 'phone = ''919999999999''', 'id = gen_random_uuid()'] LOOP
    denied := false;
    BEGIN
      EXECUTE format('UPDATE mymeal.users SET %s WHERE id = %L', t, c1);
    EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-09 customer could set %', t; END IF;  n := n + 1;
  END LOOP;
  denied := false;
  BEGIN UPDATE mymeal.users SET language = 'xx' WHERE id = c1; EXCEPTION WHEN check_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-21 accepted language xx'; END IF;  n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.users WHERE id = c1; GET DIAGNOSTICS c = ROW_COUNT; IF c = 0 THEN denied := true; END IF;
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-09 customer deleted own row'; END IF;  n := n + 1;
  RESET ROLE;

  -- ===== AC-AUTH-13 secrets are out of reach; service-only functions are closed to everyone else =====
  FOREACH t IN ARRAY ARRAY['mymeal.cook_credentials', 'mymeal.auth_throttle', 'mymeal.staff_invites'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = t::regclass) THEN RAISE EXCEPTION 'FAIL AC-AUTH-13 RLS off on %', t; END IF;  n := n + 1;
    FOR who IN SELECT unnest(ARRAY['anon', 'authenticated']) AS r LOOP
      IF has_table_privilege(who.r, t, 'select') OR has_table_privilege(who.r, t, 'insert') OR has_table_privilege(who.r, t, 'update') OR has_table_privilege(who.r, t, 'delete') THEN
        RAISE EXCEPTION 'FAIL AC-AUTH-13 % can touch %', who.r, t;
      END IF;  n := n + 1;
    END LOOP;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['mymeal.verify_cook_pin(text,text)', 'mymeal.throttle_hit(text,integer,integer)', 'mymeal.throttle_count(text,integer)', 'mymeal.throttle_reset(text)'] LOOP
    IF has_function_privilege('anon', t, 'execute') OR has_function_privilege('authenticated', t, 'execute') THEN RAISE EXCEPTION 'FAIL AC-AUTH-13 % is open', t; END IF;  n := n + 1;
    IF NOT has_function_privilege('service_role', t, 'execute') THEN RAISE EXCEPTION 'FAIL AC-AUTH-13 service cannot run %', t; END IF;  n := n + 1;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['mymeal.set_cook_pin(uuid,text,text)', 'mymeal.invite_staff(text,text)', 'mymeal.change_admin_role(uuid,text)', 'mymeal.set_user_active(uuid,boolean)'] LOOP
    IF has_function_privilege('anon', t, 'execute') THEN RAISE EXCEPTION 'FAIL AC-AUTH-14 anon can run %', t; END IF;  n := n + 1;
  END LOOP;

  -- ===== AC-AUTH-12 / 14 setting a PIN =====
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOREACH t IN ARRAY ARRAY['', '123', '12345', '12a4', '0000', '7777', '1234', '4321', '2345', '9876', '0123', '3210'] LOOP
    denied := false;
    BEGIN PERFORM mymeal.set_cook_pin(cookU, 'Meena', t); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-12 accepted PIN %', t; END IF;  n := n + 1;
  END LOOP;
  PERFORM mymeal.set_cook_pin(cookU, '  Meena ', '4821');
  denied := false;
  BEGIN PERFORM mymeal.set_cook_pin(cook2, 'MEENA', '1357'); EXCEPTION WHEN unique_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-15 two cooks with one sign-in name'; END IF;  n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.set_cook_pin(c1, 'Asha', '1357'); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-14 gave a customer a PIN'; END IF;  n := n + 1;
  RESET ROLE;
  SELECT pin_hash INTO t FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF t IS NULL OR t = '4821' OR t NOT LIKE '$2%' THEN RAISE EXCEPTION 'FAIL AC-AUTH-13 PIN is not a bcrypt hash'; END IF;  n := n + 1;
  SELECT sign_in_name INTO t FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF t <> 'Meena' THEN RAISE EXCEPTION 'FAIL AC-AUTH-15 name not trimmed: [%]', t; END IF;  n := n + 1;

  -- who may call set_cook_pin (AC-AUTH-14)
  FOR who IN SELECT * FROM (VALUES ('customer', c1), ('cook', cookU), ('support', sup), ('ai_quality', ai), ('dietitian', diet)) v(label, id) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.set_cook_pin(cookU, 'Meena', '2580'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    RESET ROLE;
    IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-AUTH-14 % set a cook PIN', who.label; END IF;  n := n + 1;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SET LOCAL ROLE anon;
  denied := false;
  BEGIN PERFORM mymeal.set_cook_pin(cookU, 'Meena', '2580'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-AUTH-14 anon set a cook PIN'; END IF;  n := n + 1;

  -- ===== AC-AUTH-15 / 16 signing in with name and PIN =====
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOREACH t IN ARRAY ARRAY['meena', '  MEENA ', E'\uFF2D\uFF25\uFF25\uFF2E\uFF21'] LOOP
    j := mymeal.verify_cook_pin(t, '4821');
    IF j->>'ok' <> 'true' OR (j->>'user_id')::uuid <> cookU THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-15 name [%] gave %', t, j; END IF;  n := n + 1;
  END LOOP;
  j  := mymeal.verify_cook_pin('nobody', '4821');
  j2 := mymeal.verify_cook_pin('meena', '9999');
  IF j <> j2 OR j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-16 answers differ: % vs %', j, j2; END IF;  n := n + 1;
  j := mymeal.verify_cook_pin(NULL, NULL);
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-16 null input %', j; END IF;  n := n + 1;
  RESET ROLE;
  SELECT failed_count INTO c FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-17 failed_count %', c; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  PERFORM mymeal.verify_cook_pin('meena', '4821');
  RESET ROLE;
  SELECT failed_count INTO c FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-17 a right PIN did not reset the count (%)', c; END IF;  n := n + 1;

  -- ===== AC-AUTH-17 five wrong PINs lock the name for 15 minutes =====
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOR i IN 1..5 LOOP
    j := mymeal.verify_cook_pin('meena', '9999');
    IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-17 wrong PIN % gave %', i, j; END IF;  n := n + 1;
  END LOOP;
  j := mymeal.verify_cook_pin('meena', '4821');
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-SF-01 right PIN while locked gave %', j; END IF;  n := n + 1;
  RESET ROLE;
  SELECT locked_until INTO ts FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF ts IS NULL OR ts < now() + interval '14 minutes' OR ts > now() + interval '16 minutes' THEN RAISE EXCEPTION 'FAIL AC-AUTH-17 locked_until %', ts; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOR i IN 1..4 LOOP PERFORM mymeal.verify_cook_pin('meena', '9999'); END LOOP;
  RESET ROLE;
  SELECT locked_until, failed_count INTO ts2, c FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF ts2 <> ts OR c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-17 tries while locked changed the lock (% vs %, count %)', ts, ts2, c; END IF;  n := n + 1;
  UPDATE mymeal.cook_credentials SET locked_until = now() - interval '1 second' WHERE user_id = cookU;            -- 15 minutes pass
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  j := mymeal.verify_cook_pin('meena', '4821');
  RESET ROLE;
  IF j->>'ok' <> 'true' THEN RAISE EXCEPTION 'FAIL AC-AUTH-17 could not sign in after the lock ended: %', j; END IF;  n := n + 1;

  -- ===== AC-AUTH-18 three lockouts in a day need an admin =====
  FOR k IN 1..2 LOOP                                                                                              -- the first lockout was above; two more
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SET LOCAL ROLE service_role;
    FOR i IN 1..5 LOOP PERFORM mymeal.verify_cook_pin('meena', '9999'); END LOOP;
    RESET ROLE;
    UPDATE mymeal.cook_credentials SET locked_until = now() - interval '1 second' WHERE user_id = cookU;
  END LOOP;
  SELECT admin_reset_required INTO got FROM mymeal.cook_credentials WHERE user_id = cookU;
  IF NOT got THEN RAISE EXCEPTION 'FAIL AC-AUTH-18 no admin reset after three lockouts'; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  j := mymeal.verify_cook_pin('meena', '4821');
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-SF-01 right PIN awaiting reset gave %', j; END IF;  n := n + 1;
  j := mymeal.verify_cook_pin('meena', '9999');
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-18 wrong PIN gave %', j; END IF;  n := n + 1;
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_user_id = cookU AND action = 'cook_pin_admin_reset_required' AND actor_kind = 'service';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-18 audit entries %', c; END IF;  n := n + 1;

  -- ===== AC-AUTH-19 an admin resets the PIN: lock cleared, sessions ended =====
  INSERT INTO auth.sessions (id, user_id) VALUES (gen_random_uuid(), cookU), (gen_random_uuid(), cookU);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.set_cook_pin(cookU, 'Meena', '9081');
  RESET ROLE;
  SELECT count(*) INTO c FROM auth.sessions WHERE user_id = cookU;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-19 % sessions survived a reset', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_credentials WHERE user_id = cookU AND failed_count = 0 AND locked_until IS NULL AND NOT admin_reset_required;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-19 reset did not clear the lock'; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  j := mymeal.verify_cook_pin('meena', '4821');
  j2 := mymeal.verify_cook_pin('meena', '9081');
  RESET ROLE;
  IF j->>'ok' <> 'false' OR j2->>'ok' <> 'true' THEN RAISE EXCEPTION 'FAIL AC-AUTH-19 old/new PIN: % / %', j, j2; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_user_id = cookU AND action = 'cook_pin_set' AND actor_id = ops AND actor_kind = 'admin'
    AND details::text NOT LIKE '%9081%' AND details::text NOT LIKE '%4821%';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-14 audit entry for the reset (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action IN ('cook_pin_set', 'cook_pin_admin_reset_required') AND (details::text ~ '[0-9]{4}' AND details::text ~ '(9081|4821|9999)');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-13 a PIN reached the audit log'; END IF;  n := n + 1;

  -- ===== AC-AUTH-20 a switched-off cook cannot sign in =====
  UPDATE mymeal.users SET active = false WHERE id = cookU;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  j := mymeal.verify_cook_pin('meena', '9081');
  j2 := mymeal.verify_cook_pin('meena', '9999');
  RESET ROLE;
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb OR j2 <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RAISE EXCEPTION 'FAIL AC-AUTH-20 inactive cook: % / %', j, j2; END IF;  n := n + 1;
  -- AC-AUTH-28 logs and assignments are kept
  SELECT count(*) INTO c FROM mymeal.assignments WHERE cook_id = cookU;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-28 assignment lost'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id = cookU;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-28 cook profile lost'; END IF;  n := n + 1;
  UPDATE mymeal.users SET active = true WHERE id = cookU;

  -- ===== AC-AUTH-26 the permission table, checked against mymeal.can() =====
  FOR rec IN SELECT * FROM (VALUES
      ('manage_team', 'super_admin'), ('assign_cooks', 'super_admin,operations'), ('manage_cooks', 'super_admin,operations'),
      ('view_customers', 'super_admin,operations,support'), ('read_health', 'super_admin,ai_quality,dietitian'),
      ('whatsapp', 'super_admin,operations,support'), ('payments', 'super_admin,operations,support'),
      ('ai_config', 'super_admin'), ('ai_monitoring', 'super_admin,ai_quality'),
      -- added by spec 007 (migration 0013)
      ('review_cooks', 'super_admin,operations'), ('manage_complaints', 'super_admin,operations,support'),
      ('view_safety_log', 'super_admin,ai_quality'), ('view_audit_log', 'super_admin'),
      ('reveal_health', 'super_admin,operations')) a(action, allowed) LOOP
    FOR who IN SELECT * FROM (VALUES ('super_admin', boss), ('operations', ops), ('support', sup), ('ai_quality', ai), ('dietitian', diet), ('customer', c1), ('cook', cookU)) v(label, id) LOOP
      want := who.label = ANY (string_to_array(rec.allowed, ','));
      PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
      SET LOCAL ROLE authenticated;
      got := mymeal.can(rec.action);
      RESET ROLE;
      IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL AC-AUTH-26 % / %: got %, want %', who.label, rec.action, got, want; END IF;  n := n + 1;
      IF rec.action = 'read_health' THEN
        PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
        SET LOCAL ROLE authenticated;
        got := mymeal.can_review_health();
        RESET ROLE;
        IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL AC-AUTH-26 can_review_health disagrees for %', who.label; END IF;  n := n + 1;
      END IF;
      IF rec.action = 'payments' THEN
        PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
        SET LOCAL ROLE authenticated;
        got := mymeal.can_read_payments();
        RESET ROLE;
        IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL AC-AUTH-26 can_read_payments disagrees for %', who.label; END IF;  n := n + 1;
      END IF;
    END LOOP;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  got := mymeal.can('delete_everything');
  RESET ROLE;
  IF got THEN RAISE EXCEPTION 'FAIL AC-AUTH-26 an unknown action was allowed'; END IF;  n := n + 1;

  -- ===== AC-AUTH-22 / 25 invites, role changes and switching off, with an audit trail =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.invite_staff('  New@T.test ', 'support');
  PERFORM mymeal.invite_staff('new@t.test', 'ai_quality');
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.staff_invites WHERE email = 'new@t.test' AND used_at IS NULL AND admin_role = 'ai_quality'
    AND expires_at > now() + interval '6 days 23 hours' AND expires_at < now() + interval '7 days 1 hour' AND invited_by = boss;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-22 invite not stored once, lower-case, for 7 days'; END IF;  n := n + 1;
  FOR who IN SELECT * FROM (VALUES ('operations', ops), ('support', sup), ('ai_quality', ai), ('dietitian', diet), ('customer', c1)) v(label, id) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    denied := false;
    BEGIN PERFORM mymeal.invite_staff('x@t.test', 'support'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-22 % invited staff', who.label; END IF;  n := n + 1;
    denied := false;
    BEGIN PERFORM mymeal.change_admin_role(sup, 'operations'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-22 % changed a role', who.label; END IF;  n := n + 1;
    RESET ROLE;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.invite_staff('y@t.test', 'cook'); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-22 invited a non-admin role'; END IF;  n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.invite_staff('not-an-email', 'support'); EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-22 invited a bad email'; END IF;  n := n + 1;
  PERFORM mymeal.change_admin_role(sup, 'operations');
  PERFORM mymeal.set_user_active(sup, false);
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.users WHERE id = sup AND admin_role = 'operations' AND NOT active;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-22 role change or switch-off did not apply'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss AND actor_kind = 'admin' AND subject_user_id = sup AND action IN ('admin_role_changed', 'user_deactivated');
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-AUTH-25 audit entries for role change and switch-off (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = boss AND action = 'staff_invited' AND details->>'email' = 'new@t.test';
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-AUTH-25 audit entries for invites (%)', c; END IF;  n := n + 1;
  -- operations may switch a cook off (manage_cooks) but not staff (manage_team)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.set_user_active(cook2, false);
  denied := false;
  BEGIN PERFORM mymeal.set_user_active(ai, false); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  RESET ROLE;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-AUTH-22 operations switched off staff'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.users WHERE id = cook2 AND NOT active;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-22 operations could not switch off a cook'; END IF;  n := n + 1;
  UPDATE mymeal.users SET active = true WHERE id IN (sup, cook2);

  -- ===== AC-AUTH-24 the last active super admin stays =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  denied := false;
  BEGIN PERFORM mymeal.set_user_active(boss, false); EXCEPTION WHEN integrity_constraint_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-24 switched off the last super admin'; END IF;  n := n + 1;
  denied := false;
  BEGIN PERFORM mymeal.change_admin_role(boss, 'operations'); EXCEPTION WHEN integrity_constraint_violation THEN denied := true; END;
  IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-24 demoted the last super admin'; END IF;  n := n + 1;
  RESET ROLE;
  denied := false;
  BEGIN UPDATE mymeal.users SET active = false WHERE id = boss; EXCEPTION WHEN integrity_constraint_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-AUTH-24 a direct update switched off the last super admin'; END IF;  n := n + 1;
  denied := false;
  BEGIN DELETE FROM mymeal.users WHERE id = boss; EXCEPTION WHEN integrity_constraint_violation OR foreign_key_violation THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-AUTH-24 deleted the last super admin'; END IF;  n := n + 1;
  UPDATE mymeal.users SET admin_role = 'super_admin' WHERE id = ops2;                                              -- a second super admin
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.change_admin_role(boss, 'operations');                                                            -- now allowed
  RESET ROLE;
  SELECT count(*) INTO c FROM mymeal.users WHERE id = boss AND admin_role = 'operations';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-AUTH-24 could not demote one of two super admins'; END IF;  n := n + 1;
  UPDATE mymeal.users SET admin_role = 'super_admin' WHERE id = boss;

  -- ===== AC-AUTH-27 a switched-off person loses everything, token or not =====
  FOR who IN SELECT * FROM (VALUES ('customer', c1), ('cook', cookU), ('super_admin', boss), ('operations', ops), ('ai_quality', ai), ('dietitian', diet)) v(label, id) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO c FROM mymeal.users;
    IF c = 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % cannot read while active', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.ingredients;
    IF c = 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % sees no ingredients while active', who.label; END IF;  n := n + 1;
    RESET ROLE;

    UPDATE mymeal.users SET active = false WHERE id = who.id;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    IF mymeal.my_role() IS NOT NULL OR mymeal.my_admin_role() IS NOT NULL OR mymeal.is_admin() OR mymeal.can_review_health() OR mymeal.can_read_payments() OR mymeal.can('manage_team') THEN
      RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % keeps a role while switched off', who.label;
    END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.users;                       IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads users', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.ingredients;                 IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads ingredients', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.households;                  IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads households', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.health_profiles;             IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads health profiles', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.assignments;                 IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads assignments', who.label; END IF;  n := n + 1;
    SELECT count(*) INTO c FROM mymeal.cook_profiles;               IF c <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % reads cook profiles', who.label; END IF;  n := n + 1;
    denied := false;
    BEGIN PERFORM mymeal.read_health_profile(p1, 'checking'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
    IF NOT denied THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-27 % read a health profile while switched off', who.label; END IF;  n := n + 1;
    RESET ROLE;

    UPDATE mymeal.users SET active = true WHERE id = who.id;
  END LOOP;
  -- and an active dietitian still can (the switch-off check did not break the real path)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.read_health_profile(p1, 'checking');
  RESET ROLE;
  n := n + 1;

  -- ===== throttle (AC-AUTH-04 / 05 state in Postgres) =====
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOR i IN 1..3 LOOP
    j := mymeal.throttle_hit('req:+919000000000', 3, 600);
    IF j->>'allowed' <> 'true' THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-04 hit % refused', i; END IF;  n := n + 1;
  END LOOP;
  j := mymeal.throttle_hit('req:+919000000000', 3, 600);
  IF j->>'allowed' <> 'false' OR (j->>'retry_after_sec')::int NOT BETWEEN 1 AND 600 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-04 4th hit gave %', j; END IF;  n := n + 1;
  j := mymeal.throttle_count('req:+919000000000', 600);
  IF (j->>'count')::int <> 3 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-04 count %', j; END IF;  n := n + 1;
  j := mymeal.throttle_hit('req:+919111111111', 3, 600);
  IF j->>'allowed' <> 'true' THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-04 keys are not independent'; END IF;  n := n + 1;
  RESET ROLE;
  UPDATE mymeal.auth_throttle SET at = at - interval '11 minutes' WHERE key = 'req:+919000000000';                -- 10 minutes pass
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  j := mymeal.throttle_hit('req:+919000000000', 3, 600);
  IF j->>'allowed' <> 'true' THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-04 still refused after the window'; END IF;  n := n + 1;
  PERFORM mymeal.throttle_reset('req:+919000000000');
  j := mymeal.throttle_count('req:+919000000000', 600);
  IF (j->>'count')::int <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-AUTH-05 reset did not clear'; END IF;  n := n + 1;
  RESET ROLE;

  -- ===== 0007 review fixes =====
  -- every table carries the active_only policy (AC-AUTH-27), so a table added later cannot be forgotten
  SELECT count(*) INTO c FROM pg_tables t WHERE t.schemaname = 'mymeal' AND t.tablename NOT IN ('cook_credentials', 'auth_throttle', 'staff_invites')
    AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'mymeal' AND p.tablename = t.tablename AND p.policyname = 'active_only');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-AUTH-27 % tables lack active_only', c; END IF;  n := n + 1;
  -- a locked name answers "wrong" to a wrong PIN, so locking does not reveal which names exist (AC-AUTH-16)
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  FOR i IN 1..5 LOOP PERFORM mymeal.verify_cook_pin('meena', '1111'); END LOOP;
  j := mymeal.verify_cook_pin('meena', '2222');
  RESET ROLE;
  IF j <> '{"ok": false, "reason": "wrong"}'::jsonb THEN RAISE EXCEPTION 'FAIL AC-AUTH-16 locked name leaked: %', j; END IF;  n := n + 1;
  -- switching off bans sign-in at Supabase; the server may do it too (AC-AUTH-20)
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  PERFORM mymeal.set_user_active(cook2, false);
  RESET ROLE;
  IF (SELECT banned_until FROM auth.users WHERE id = cook2) IS NULL THEN RAISE EXCEPTION 'FAIL AC-AUTH-20 not banned at sign-in'; END IF;  n := n + 1;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SET LOCAL ROLE service_role;
  PERFORM mymeal.set_user_active(cook2, true);
  RESET ROLE;
  IF (SELECT banned_until FROM auth.users WHERE id = cook2) IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-AUTH-20 ban not lifted'; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

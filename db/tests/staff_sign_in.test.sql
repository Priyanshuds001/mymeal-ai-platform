-- Spec 028 (AC-ASI-03, 06, 08, 09, 10, 12).
DO $t$
DECLARE
  boss uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); newbie uuid := gen_random_uuid();
  tag text := substr(gen_random_uuid()::text, 1, 8); sess uuid := gen_random_uuid(); denied boolean; j jsonb; n int := 0;
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (boss, 'boss-' || tag || '@example.test', now()), (staff, 'staff-' || tag || '@example.test', now()), (cust, 'cust-' || tag || '@example.test', now());
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin' WHERE id = boss;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'operations' WHERE id = staff;
  INSERT INTO mymeal.staff_invites (email, admin_role) VALUES ('new-' || tag || '@example.test', 'support');

  -- AC-ASI-03 who may be sent a link
  SET LOCAL ROLE service_role;
  IF mymeal.staff_link_for('staff-' || tag || '@example.test') IS DISTINCT FROM 'staff' THEN RAISE EXCEPTION 'FAIL AC-ASI-03 staff'; END IF; n := n + 1;
  IF mymeal.staff_link_for('new-' || tag || '@example.test') IS DISTINCT FROM 'invited' THEN RAISE EXCEPTION 'FAIL AC-ASI-03 invited'; END IF; n := n + 1;
  IF mymeal.staff_link_for('cust-' || tag || '@example.test') IS NOT NULL OR mymeal.staff_link_for('who@example.test') IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-ASI-03 stranger'; END IF; n := n + 1;
  RESET ROLE;
  IF has_function_privilege('anon', 'mymeal.staff_link_for(text)', 'execute') OR has_function_privilege('authenticated', 'mymeal.staff_link_for(text)', 'execute')
    THEN RAISE EXCEPTION 'FAIL AC-ASI-02 the list of staff can be asked'; END IF; n := n + 1;

  -- AC-ASI-06 the invited person's account gets the role when the link is used
  INSERT INTO auth.users (id, email) VALUES (newbie, 'new-' || tag || '@example.test');
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = newbie;
  IF NOT EXISTS (SELECT 1 FROM mymeal.users WHERE id = newbie AND role = 'admin' AND admin_role = 'support') THEN RAISE EXCEPTION 'FAIL AC-ASI-06'; END IF; n := n + 1;

  -- AC-ASI-08 a session without the code has no staff powers, but can learn that a code is needed
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated', 'aal', 'aal1', 'session_id', sess)::text, true);
  SET LOCAL ROLE authenticated;
  IF mymeal.is_admin() OR mymeal.can('manage_team') OR mymeal.is_active() OR mymeal.my_role() IS NOT NULL OR mymeal.my_admin_role() IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-ASI-08 powers at aal1'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.users) THEN RAISE EXCEPTION 'FAIL AC-ASI-08 rows at aal1'; END IF; n := n + 1;
  j := mymeal.my_staff_state();
  IF j <> '{"staff": true, "expired": false}'::jsonb THEN RAISE EXCEPTION 'FAIL state %', j; END IF; n := n + 1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT mymeal.is_active() THEN RAISE EXCEPTION 'FAIL a customer needs no code'; END IF; n := n + 1;
  RESET ROLE;

  -- with the code
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated', 'aal', 'aal2', 'session_id', sess)::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT (mymeal.is_admin() AND mymeal.can('manage_team') AND mymeal.touch_staff_session()) THEN RAISE EXCEPTION 'FAIL AC-ASI-08 powers at aal2'; END IF; n := n + 1;
  -- AC-ASI-09 reset another's authenticator, never your own
  denied := false;
  BEGIN PERFORM mymeal.admin_log_mfa_reset(boss); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL AC-ASI-09 reset own'; END IF; n := n + 1;
  PERFORM mymeal.admin_log_mfa_reset(staff);
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE actor_id = boss AND subject_user_id = staff AND action = 'staff_mfa_reset') THEN RAISE EXCEPTION 'FAIL AC-ASI-09 audit'; END IF; n := n + 1;

  -- AC-ASI-10 unused for 12 hours
  UPDATE mymeal.staff_sessions SET last_used_at = now() - interval '13 hours' WHERE session_id = sess;
  SET LOCAL ROLE authenticated;
  IF mymeal.is_admin() OR mymeal.touch_staff_session() OR NOT (mymeal.my_staff_state() ->> 'expired')::boolean THEN RAISE EXCEPTION 'FAIL AC-ASI-10'; END IF; n := n + 1;
  RESET ROLE;

  -- AC-ASI-12 a deactivated person gets no link
  UPDATE mymeal.users SET active = false WHERE id = staff;
  SET LOCAL ROLE service_role;
  IF mymeal.staff_link_for('staff-' || tag || '@example.test') IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-ASI-12'; END IF; n := n + 1;
  RESET ROLE;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

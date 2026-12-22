-- Spec 007 part B: AC-ADM-25..33 against the database. Needs migrations 0001..0015.
-- One DO block. A failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;
  c int;
  t text;
  r record;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid();    support uuid := gen_random_uuid();   boss uuid := gen_random_uuid();   ai uuid := gen_random_uuid();
  ck1 uuid := gen_random_uuid();    ck2 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();
  k1 uuid;                          a1 uuid := gen_random_uuid();        a2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE; END;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO r;
    RESET ROLE;
    RETURN r;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1,cust2,ops,support,boss,ai,ck1,ck2]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),
    (ops,'admin','operations','Ops'),(support,'admin','support','Support'),(boss,'admin','super_admin','Boss'),(ai,'admin','ai_quality','AI'),
    (ck1,'cook',NULL,'Cook 1'),(ck2,'cook',NULL,'Cook 2')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (ck1,'Baner','approved',true),(ck2,'Baner','approved',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true, suspended = false;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder, conditions) VALUES (p1,h1,'Asha',true,ARRAY['diabetes']);
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind) VALUES (h1,'active','weekly');
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES
    (a1, h1, ck1, 'active', today - 3, '{lunch}', '12:00', '13:00');

  -- ===== AC-ADM-28 complaints: the type sets priority and the clock =====
  t := pg_temp.as_user(cust1, format('insert into mymeal.complaints (household_id, type) values (%L, %L)', h1, 'billing'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 a customer wrote a complaint directly (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('insert into mymeal.complaints (household_id, cook_id, type, priority, due_at, status, in_safety_log) values (%L, %L, %L, %L, now() + interval ''30 days'', %L, true)', h1, ck1, 'allergy_safety', 'normal', 'closed'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 support could not add a complaint (%)', t; END IF;  n := n + 1;
  SELECT * INTO r FROM mymeal.complaints WHERE household_id = h1 AND opened_by = support;
  IF r.priority <> 'safety' OR r.status <> 'open' OR r.in_safety_log THEN RAISE EXCEPTION 'FAIL AC-ADM-28 the caller set priority, status or log flag'; END IF;  n := n + 1;
  IF r.due_at <> r.opened_at + interval '1 hour' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 safety clock is not 1 hour'; END IF;  n := n + 1;
  k1 := r.id;
  t := pg_temp.as_user(support, format('insert into mymeal.complaints (household_id, type) values (%L, %L)', h1, 'billing'));
  SELECT * INTO r FROM mymeal.complaints WHERE household_id = h1 AND type = 'billing';
  IF r.priority <> 'normal' OR r.due_at <> r.opened_at + interval '24 hours' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 normal clock is not 24 hours'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('insert into mymeal.complaints (household_id, type) values (%L, %L)', h1, 'other'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 a customer reported for another home (%)', t; END IF;  n := n + 1;
  t := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.complaints');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 a customer read the complaints queue'; END IF;  n := n + 1;
  t := pg_temp.val_as(support, 'select (count(*) >= 2)::text from mymeal.complaints');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ADM-28 support could not read complaints'; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('update mymeal.complaints set status = %L where id = %L', 'closed', k1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 a direct update was allowed (%)', t; END IF;  n := n + 1;

  -- ===== AC-ADM-29 actions =====
  t := pg_temp.as_user(ai, format('select mymeal.close_complaint(%L, %L)', k1, 'x'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 AI quality closed a complaint (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.close_complaint(%L, %L)', k1, '  '));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 closed without a note (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.log_complaint_to_safety(%L)', k1));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 add to safety log refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE id = k1 AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-29 complaint not in the safety log'; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.close_complaint(%L, %L)', k1, 'Spoke to the family'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 close refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.complaints WHERE id = k1 AND status = 'closed' AND closed_by = support AND notes = ARRAY['Spoke to the family'];
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-29 close did not record who and why'; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.close_complaint(%L, %L)', k1, 'again'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-ADM-29 a closed complaint was closed again (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'close_complaint' AND actor_id = support;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 close not audited'; END IF;  n := n + 1;

  -- ===== AC-ADM-30 suspend and reinstate a cook =====
  t := pg_temp.as_user(support, format('select mymeal.suspend_cook(%L, %L)', ck1, 'Allergy mix-up'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 support suspended a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.suspend_cook(%L, %L)', ck1, ' '));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 suspended without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.suspend_cook(%L, %L, %L)', ck1, 'Allergy mix-up', k1));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 suspend refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id = ck1 AND suspended;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-30 cook not suspended'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a1 AND needs_replacement;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-30 upcoming visits not flagged'; END IF;  n := n + 1;
  INSERT INTO mymeal.assignments (id, household_id, status, start_date, meals, visit_start, visit_end) VALUES (a2, h2, 'needs_assignment', today, '{dinner}', '19:00', '20:00');
  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L)', a2, ck1));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 a suspended cook got a new home (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.reinstate_cook(%L, %L)', ck1, ''));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 reinstated without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.reinstate_cook(%L, %L)', ck1, 'Review cleared'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-30 reinstate refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles cp JOIN mymeal.assignments a ON a.cook_id = cp.user_id WHERE cp.user_id = ck1 AND NOT cp.suspended AND NOT a.needs_replacement;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-30 reinstate did not clear the flags'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action IN ('suspend_cook', 'reinstate_cook') AND actor_id = ops;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 suspend and reinstate not audited'; END IF;  n := n + 1;

  -- ===== AC-ADM-26 revealing health details =====
  t := pg_temp.as_user(support, format('select * from mymeal.reveal_health(%L, %L)', p1, 'Because'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 support revealed health details (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ai, format('select * from mymeal.reveal_health(%L, %L)', p1, 'Because'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 AI quality used the admin reveal route (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select * from mymeal.reveal_health(%L, %L)', p1, 'Because'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 a customer used the reveal route (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select * from mymeal.reveal_health(%L, %L)', p1, '  '));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 revealed without a reason (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'reveal_health';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ADM-26 a refused reveal was logged as a read'; END IF;  n := n + 1;
  t := pg_temp.val_as(ops, format('select name from mymeal.reveal_health(%L, %L)', p1, 'Allergy complaint'));
  IF t <> 'Asha' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 operations could not reveal (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(boss, format('select * from mymeal.reveal_health(%L, %L)', p1, 'Second check'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-26 super admin could not reveal (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'reveal_health' AND subject_profile_id = p1 AND subject_household_id = h1 AND actor_id = ops AND reason = 'Allergy complaint';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-26 the reveal was not audited with its reason'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'reveal_health' AND (reason ILIKE '%diabetes%' OR details::text ILIKE '%diabetes%');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ADM-33 an audit row holds health values'; END IF;  n := n + 1;

  -- ===== AC-ADM-25 pause and cancel service =====
  t := pg_temp.as_user(ai, format('select mymeal.set_service(%L, %L, %L)', h1, 'paused', 'x'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 AI quality paused service (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.set_service(%L, %L, %L)', h1, 'paused', ''));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 paused without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.set_service(%L, %L, %L)', h1, 'expired', 'x'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 an odd status was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.set_service(%L, %L, %L)', h1, 'paused', 'Family away'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 pause refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions s JOIN mymeal.assignments a ON a.household_id = s.household_id WHERE s.household_id = h1 AND s.status = 'paused' AND a.status = 'paused';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-25 pause did not reach the subscription and visits'; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.set_service(%L, %L, %L)', h1, 'cancelled', 'Asked to cancel'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 cancel refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions s JOIN mymeal.assignments a ON a.household_id = s.household_id WHERE s.household_id = h1 AND s.status = 'cancelled' AND a.status = 'cancelled';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-25 cancel did not reach the subscription and visits'; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.set_service(%L, %L, %L)', h1, 'paused', 'again'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-25 a cancelled service was paused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action IN ('pause_service', 'cancel_service') AND subject_household_id = h1 AND reason IN ('Family away', 'Asked to cancel');
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 service changes not audited'; END IF;  n := n + 1;

  -- ===== AC-ADM-31..33 who reads the logs, and that nobody edits them =====
  INSERT INTO mymeal.validation_log (rule_id, ingredient, outcome) VALUES ('SAF-01', 'peanut', 'blocked');
  t := pg_temp.val_as(ai, 'select (count(*) >= 1)::text from mymeal.validation_log');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 AI quality could not read the safety log'; END IF;  n := n + 1;
  t := pg_temp.val_as(boss, 'select (count(*) >= 1)::text from mymeal.validation_log');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 super admin could not read the safety log'; END IF;  n := n + 1;
  t := pg_temp.val_as(ops, 'select count(*)::text from mymeal.validation_log');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 operations read the safety log'; END IF;  n := n + 1;
  t := pg_temp.val_as(support, 'select count(*)::text from mymeal.validation_log');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 support read the safety log'; END IF;  n := n + 1;
  t := pg_temp.val_as(boss, 'select (count(*) >= 1)::text from mymeal.audit_log');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 super admin could not read the audit log'; END IF;  n := n + 1;
  FOR r IN SELECT * FROM (VALUES ('operations', ops), ('support', support), ('ai_quality', ai), ('customer', cust1)) v(label, id) LOOP
    t := pg_temp.val_as(r.id, 'select count(*)::text from mymeal.audit_log');
    IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-33 % read the audit log', r.label; END IF;  n := n + 1;
  END LOOP;
  FOR r IN SELECT * FROM (VALUES ('boss', boss), ('ops', ops), ('ai', ai)) v(label, id) LOOP
    t := pg_temp.as_user(r.id, 'update mymeal.audit_log set reason = ''edited''');
    IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-32 % edited the audit log (%)', r.label, t; END IF;  n := n + 1;
    t := pg_temp.as_user(r.id, 'delete from mymeal.validation_log');
    IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-32 % deleted from the safety log (%)', r.label, t; END IF;  n := n + 1;
  END LOOP;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

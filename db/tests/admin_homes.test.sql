-- Spec 007 part C: AC-ADM-37, 38 against the database. Needs migrations 0001..0098.
-- One DO block. A failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;
  c int;
  t text;
  r record;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid();   ops uuid := gen_random_uuid();   support uuid := gen_random_uuid();   ai uuid := gen_random_uuid();
  ck uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     p1 uuid := gen_random_uuid();    pc uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();     m_future uuid := gen_random_uuid();   m_past uuid := gen_random_uuid();   m_done uuid := gen_random_uuid();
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

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust,ops,support,ai,ck]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust,'customer',NULL,'Cust'),(ops,'admin','operations','Ops'),(support,'admin','support','Support'),(ai,'admin','ai_quality','AI'),(ck,'cook',NULL,'Cook')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (ck,'Baner','approved',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1, cust, 'Kulkarni', 'Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder, conditions) VALUES (p1, h1, 'Asha', true, ARRAY['diabetes']), (pc, h1, 'Rohan', false, '{}');
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind) VALUES (h1, 'active', 'weekly');
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h1, ck, 'active');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h1, today - 2, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, status, engine_version, prompt_version, checked_at) VALUES
    (m_future, pl, today + 2, 'lunch', 1, 'scheduled', 'e1', 'p1', clock_timestamp()),
    (m_past, pl, today - 1, 'lunch', 1, 'scheduled', 'e1', 'p1', clock_timestamp()),
    (m_done, pl, today + 3, 'lunch', 1, 'served', 'e1', 'p1', clock_timestamp());

  -- ===== AC-ADM-37 an admin cannot record consent for a customer =====
  FOR r IN SELECT * FROM (VALUES ('operations', ops), ('support', support), ('ai_quality', ai)) v(label, id) LOOP
    t := pg_temp.as_user(r.id, format('insert into mymeal.consent_records (household_id, profile_id, action, version, recorded_by) values (%L, %L, %L, %L, %L)', h1, pc, 'given', 'v0', r.id));
    IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-37 % recorded consent (%)', r.label, t; END IF;  n := n + 1;
  END LOOP;
  t := pg_temp.as_user(cust, format('insert into mymeal.consent_records (household_id, profile_id, action, version, recorded_by) values (%L, %L, %L, %L, %L)', h1, pc, 'given', 'v0', cust));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-37 the customer could not give consent (%)', t; END IF;  n := n + 1;

  -- ===== AC-ADM-38 delete home =====
  t := pg_temp.as_user(ai, format('select mymeal.delete_home(%L, %L)', h1, 'x'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 AI quality deleted a home (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust, format('select mymeal.delete_home(%L, %L)', h1, 'x'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a customer used the admin delete (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.delete_home(%L, %L)', h1, '  '));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 deleted without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.delete_home(%L, %L)', gen_random_uuid(), 'Moved'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 deleted a home that does not exist (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE household_id = h1 AND status = 'active';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a refused delete changed the service'; END IF;  n := n + 1;

  t := pg_temp.as_user(support, format('select mymeal.delete_home(%L, %L)', h1, 'Family moved away'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 delete refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE household_id = h1 AND status = 'cancelled';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-38 service not stopped'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE household_id = h1 AND status = 'cancelled';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-38 visits not cancelled'; END IF;  n := n + 1;
  SELECT status INTO t FROM mymeal.meals WHERE id = m_future;
  IF t <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a future meal was left scheduled (%)', t; END IF;  n := n + 1;
  -- the customer cannot put any of them back (0098): not these, and not one they skipped before the home was deleted
  IF (SELECT skip_reason FROM mymeal.meals WHERE id = m_future) <> 'home_deleted' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 deleted meals look like the customer''s own skip'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust, format('select mymeal.unskip_meal(%L)', m_future));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a meal of a deleted home was put back (%)', t; END IF;  n := n + 1;
  UPDATE mymeal.meals SET skip_reason = 'skipped' WHERE id = m_future;
  t := pg_temp.as_user(cust, format('select mymeal.unskip_meal(%L)', m_future));
  IF t <> '23514' OR (SELECT status FROM mymeal.meals WHERE id = m_future) <> 'skipped' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 an own skip in a deleted home was put back (%)', t; END IF;  n := n + 1;
  SELECT status INTO t FROM mymeal.meals WHERE id = m_past;
  IF t <> 'scheduled' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a past meal was changed (%)', t; END IF;  n := n + 1;
  SELECT status INTO t FROM mymeal.meals WHERE id = m_done;
  IF t <> 'served' THEN RAISE EXCEPTION 'FAIL AC-ADM-38 a served meal was changed (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.health_profiles WHERE household_id = h1;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-ADM-38 delete erased people'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'delete_home' AND subject_household_id = h1 AND actor_id = support AND reason = 'Family moved away';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 delete not audited with its reason'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'delete_home' AND (reason ILIKE '%diabetes%' OR details::text ILIKE '%diabetes%');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ADM-38 the audit row holds health details'; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

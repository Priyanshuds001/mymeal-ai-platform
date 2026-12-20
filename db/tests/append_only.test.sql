-- Spec 002: AC-DB-09. audit_log, validation_log and meal_status_events reject UPDATE, DELETE and TRUNCATE for everyone.
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  u1 uuid := gen_random_uuid();
  hh uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();
  ml uuid := gen_random_uuid();
  aid uuid;
  vid uuid;
  sid uuid;
  tbl text;
  ok boolean;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (u1, u1 || '@t.test');
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (u1, 'admin', 'super_admin', 'Boss') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (hh, u1, 'h');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, engine_version, prompt_version)
    VALUES (pl, hh, current_date, current_date + 6, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version)
    VALUES (ml, pl, current_date, 'lunch', 1, 'e1', 'p1');

  INSERT INTO mymeal.audit_log (actor_id, actor_role, action, reason) VALUES (u1, 'admin', 'read_health_profile', 'test') RETURNING id INTO aid;
  INSERT INTO mymeal.validation_log (rule_id, plan_id, ingredient, outcome) VALUES ('SAF-01', pl, 'peanut', 'blocked') RETURNING id INTO vid;
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (ml, 'scheduled', u1) RETURNING id INTO sid;

  -- as the table owner
  FOREACH tbl IN ARRAY ARRAY['audit_log', 'validation_log', 'meal_status_events'] LOOP
    ok := false;
    BEGIN
      EXECUTE format('UPDATE mymeal.%I SET id = id', tbl);
    EXCEPTION WHEN OTHERS THEN ok := true; END;
    IF NOT ok THEN RAISE EXCEPTION 'FAIL AC-DB-09 UPDATE allowed on %', tbl; END IF;
    ok := false;
    BEGIN
      EXECUTE format('DELETE FROM mymeal.%I', tbl);
    EXCEPTION WHEN OTHERS THEN ok := true; END;
    IF NOT ok THEN RAISE EXCEPTION 'FAIL AC-DB-09 DELETE allowed on %', tbl; END IF;
    ok := false;
    BEGIN
      EXECUTE format('TRUNCATE mymeal.%I', tbl);
    EXCEPTION WHEN OTHERS THEN ok := true; END;
    IF NOT ok THEN RAISE EXCEPTION 'FAIL AC-DB-09 TRUNCATE allowed on %', tbl; END IF;
    n := n + 3;
  END LOOP;

  -- as a signed-in super admin
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  ok := false;
  BEGIN
    UPDATE mymeal.audit_log SET reason = 'edited';
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  IF NOT ok THEN RESET ROLE; RAISE EXCEPTION 'FAIL AC-DB-09 super admin can edit audit_log'; END IF;
  ok := false;
  BEGIN
    DELETE FROM mymeal.audit_log;
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  RESET ROLE;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL AC-DB-09 super admin can delete audit_log'; END IF;
  n := n + 2;

  -- rows are still there
  IF (SELECT count(*) FROM mymeal.audit_log WHERE id = aid) <> 1
     OR (SELECT count(*) FROM mymeal.validation_log WHERE id = vid) <> 1
     OR (SELECT count(*) FROM mymeal.meal_status_events WHERE id = sid) <> 1 THEN
    RAISE EXCEPTION 'FAIL AC-DB-09 rows disappeared'; END IF;
  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

-- AC-ADM-23 (migration 0101): what admin_day_dishes says was planned, or held, when the cook was due. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; v jsonb; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ops uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); me uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); rc2 uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  past uuid := gen_random_uuid(); mid uuid := gen_random_uuid(); soon uuid := gen_random_uuid(); soon2 uuid := gen_random_uuid();
  noon timestamptz := ((today - 1) + time '11:00') at time zone 'Asia/Kolkata';
BEGIN
  -- the row for one day as staff see it, or null
  CREATE FUNCTION pg_temp.day(p_uid uuid, p_day date) RETURNS jsonb LANGUAGE plpgsql AS $f$
  DECLARE v jsonb;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    v := mymeal.admin_day_dishes(p_day);
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v -> 0;
  END $f$;
  -- moves a person's last health change to a chosen time
  CREATE FUNCTION pg_temp.changed(p_id uuid, p_at timestamptz) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN
    PERFORM set_config('mymeal.keep_health_stamp', 'on', true);
    UPDATE mymeal.health_profiles SET health_changed_at = p_at WHERE id = p_id;
    PERFORM set_config('mymeal.keep_health_stamp', '', true);
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust, 'customer', NULL, 'Cust'), (ops, 'admin', 'operations', 'Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, is_account_holder) VALUES (me, h, 'Asha', true);
  -- the database sets this time itself, so the test turns that off to write an old consent
  ALTER TABLE mymeal.consent_records DISABLE TRIGGER consent_records_stamp;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, created_at) VALUES (h, me, 'given', 'v0', now() - interval '20 days');
  ALTER TABLE mymeal.consent_records ENABLE TRIGGER consent_records_stamp;
  PERFORM pg_temp.changed(me, now() - interval '20 days');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e1', 'p1'), (rc2, 'Khichdi', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, confirmed_at, engine_version, prompt_version)
    VALUES (p, h, today - 3, today + 3, 'confirmed', now() - interval '9 days', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (past, p, rc, today - 3, 'lunch', 1, 'e1', 'p1', now() - interval '10 days'), (mid, p, rc, today - 1, 'lunch', 1, 'e1', 'p1', now() - interval '10 days'),
    (soon, p, rc, today + 1, 'lunch', 1, 'e1', 'p1', now() - interval '10 days');
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT x, me, 1 FROM unnest(ARRAY[past, mid, soon]) x;

  v := pg_temp.day(ops, today - 3);
  IF v ->> 'dish' <> 'Dal' OR (v ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL a plain day: %', v; END IF; n := n + 1;

  -- ===== the week goes back to the dietitian two days ago =====
  UPDATE mymeal.meal_plans SET status = 'pending_dietitian_review' WHERE id = p;
  IF (SELECT out_of_use_at FROM mymeal.meal_plans WHERE id = p) IS NULL THEN RAISE EXCEPTION 'FAIL the time is not kept'; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET out_of_use_at = now() - interval '2 days' WHERE id = p;
  IF pg_temp.day(ops, today - 3) IS NULL THEN RAISE EXCEPTION 'FAIL AC-ADM-23 a missed visit is hidden by a later review'; END IF; n := n + 1;
  IF pg_temp.day(ops, today - 1) IS NOT NULL OR pg_temp.day(ops, today + 1) IS NOT NULL THEN RAISE EXCEPTION 'FAIL a day under review counts as planned'; END IF; n := n + 1;
  -- and still after it comes back
  UPDATE mymeal.meal_plans SET status = 'confirmed' WHERE id = p;
  IF pg_temp.day(ops, today - 3) IS NULL OR pg_temp.day(ops, today + 1) IS NULL THEN RAISE EXCEPTION 'FAIL the week did not come back'; END IF; n := n + 1;
  IF pg_temp.day(ops, today - 1) IS NOT NULL THEN RAISE EXCEPTION 'FAIL a cook is blamed for a day under review'; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET out_of_use_at = NULL, back_in_use_at = NULL WHERE id = p;
  -- a week that was never confirmed is never planned
  UPDATE mymeal.meal_plans SET status = 'pending_dietitian_review', confirmed_at = NULL WHERE id = p;
  UPDATE mymeal.meal_plans SET out_of_use_at = NULL WHERE id = p;
  IF pg_temp.day(ops, today - 3) IS NOT NULL THEN RAISE EXCEPTION 'FAIL an unconfirmed week counts'; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET status = 'confirmed', confirmed_at = now() - interval '9 days' WHERE id = p;

  -- ===== a safety hold =====
  PERFORM pg_temp.changed(me, noon - interval '2 hours');
  IF (pg_temp.day(ops, today + 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL held without a flag'; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = p;
  UPDATE mymeal.meal_plans SET flagged_at = noon - interval '2 hours' WHERE id = p;
  IF NOT (pg_temp.day(ops, today + 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL AC-ADM-23 a held meal is not marked'; END IF; n := n + 1;
  IF NOT (pg_temp.day(ops, today - 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL yesterday''s held meal is not marked'; END IF; n := n + 1;
  IF (pg_temp.day(ops, today - 3) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL a visit missed before the hold is hidden'; END IF; n := n + 1;
  -- checked and released after the visit time: it was still on hold when the cook was due
  UPDATE mymeal.meals SET checked_at = noon + interval '3 hours' WHERE id IN (mid, soon);
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = p;
  UPDATE mymeal.meal_plans SET flag_cleared_at = noon + interval '3 hours' WHERE id = p;
  IF NOT (pg_temp.day(ops, today - 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL released later, so the cook is blamed'; END IF; n := n + 1;
  IF (pg_temp.day(ops, today + 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL a released meal is still held'; END IF; n := n + 1;
  -- a hold that starts after the visit time does not excuse the visit
  UPDATE mymeal.meals SET checked_at = now() - interval '10 days' WHERE id = mid;
  PERFORM pg_temp.changed(me, noon + interval '4 hours');
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = p;
  UPDATE mymeal.meal_plans SET flagged_at = noon + interval '4 hours' WHERE id = p;
  IF (pg_temp.day(ops, today - 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL a hold after the visit hides a missed visit'; END IF; n := n + 1;

  -- two dishes for one meal, only one on hold: the cook still comes for the other
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    VALUES (soon2, p, rc2, today + 1, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (soon2, me, 1);
  UPDATE mymeal.meals SET checked_at = now() - interval '10 days' WHERE id = soon;
  v := pg_temp.day(ops, today + 1);
  IF (v ->> 'held')::boolean OR v ->> 'dish' <> 'Dal, Khichdi' THEN RAISE EXCEPTION 'FAIL half a held meal: %', v; END IF; n := n + 1;

  -- consent taken back hides the meal from the cook too
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h, me, 'withdrawn', 'v0');
  IF NOT (pg_temp.day(ops, today + 1) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL a meal without consent is not marked'; END IF; n := n + 1;
  IF (pg_temp.day(ops, today - 3) ->> 'held')::boolean THEN RAISE EXCEPTION 'FAIL consent taken back later excuses an old visit'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

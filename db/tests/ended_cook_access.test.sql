-- MYAI-063. A cook whose booking has ended can no longer open the home's address and health notes through a past visit. Rolls back.
DO $t$
DECLARE n int := 0; t text; d date := mymeal.india_today(); a uuid;
  cu uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); m uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cu, ck]) x;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id = ck;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status, background_recorded) VALUES (ck, 'approved', true);
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'Home');
  INSERT INTO mymeal.household_addresses (household_id, address_line, access_notes) VALUES (h, '12 Secret Lane', 'Key under the mat');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu);
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p, 'peanut', 'severe');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e', 'p');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d - 4, d + 2, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at, status) VALUES (m, pl, rc, d - 2, 'lunch', 'e', 'p', now(), 'served');
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m, p, 1);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (h, ck, 'accepted', ARRAY['lunch'], d - 4, '11:00', '12:00') RETURNING id INTO a;
  t := pg_temp.run(ck, format('select mymeal.cook_visit(%L)::text', m));
  IF t NOT LIKE '%12 Secret Lane%' THEN RAISE EXCEPTION 'FAIL the booked cook cannot open a past visit: %', t; END IF; n := n + 1;
  UPDATE mymeal.assignments SET end_date = d - 1 WHERE id = a;
  t := pg_temp.run(ck, format('select mymeal.cook_visit(%L)::text', m));
  IF t LIKE '%Secret Lane%' OR t LIKE '%under the mat%' OR t ILIKE '%peanut%' THEN RAISE EXCEPTION 'FAIL an ended cook still reads the address or allergies'; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_today(%L)::text', d - 2));
  IF t ILIKE '%peanut%' OR t LIKE '%Asha%' THEN RAISE EXCEPTION 'FAIL an ended cook still reads who lives there and their allergies'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

-- Customer-side audit fixes against the database. Needs migrations 0001..0036.
-- One DO block; a failed check raises "FAIL ..."; success ends with ERROR "PASSED 10 assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0; c int; t text; today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid(); ck1 uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); h1 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); doc jsonb;
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN res := SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, ck1, sup]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(ck1,'cook',NULL,'Cook'),(sup,'admin','support','Sup')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1,p1,'given','1',cust1);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h1, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES (m1, pl, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1, p1, 1);

  -- only known allergen tags are stored
  doc := jsonb_build_object('members', jsonb_build_array(jsonb_build_object('id', p1, 'name', 'Asha', 'relation', 'self', 'isAccountHolder', true,
    'allergiesDeclared', true, 'allergies', jsonb_build_array(jsonb_build_object('allergen', 'peanuts', 'severity', 'severe')))));
  t := pg_temp.as_user(cust1, format('select mymeal.save_household_answers(%L, 0, %L::jsonb, %L::jsonb, %L::jsonb)', h1, doc, '[]', '[]'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL an unknown allergen tag was accepted (%)', t; END IF; n := n + 1;

  -- AC-ONB-26 a new allergy flags the confirmed week; an unchanged save does not
  doc := jsonb_set(doc, '{members,0,allergies,0,allergen}', '"peanut"');
  t := pg_temp.as_user(cust1, format('select mymeal.save_household_answers(%L, 0, %L::jsonb, %L::jsonb, %L::jsonb)', h1, doc, '[]', '[]'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL a new allergy was not saved (%)', t; END IF; n := n + 1;
  SELECT open_unsafe_flags INTO c FROM mymeal.meal_plans WHERE id = pl;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ONB-26 the confirmed week was not flagged (%)', c; END IF; n := n + 1;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = pl;
  t := pg_temp.as_user(cust1, format('select mymeal.save_household_answers(%L, 1, %L::jsonb, %L::jsonb, %L::jsonb)', h1, doc, '[]', '[]'));
  SELECT open_unsafe_flags INTO c FROM mymeal.meal_plans WHERE id = pl;
  IF t <> 'ok' OR c <> 0 THEN RAISE EXCEPTION 'FAIL an unchanged save flagged the week (% %)', t, c; END IF; n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.save_household_answers_write(%L, 2, %L::jsonb, %L::jsonb, %L::jsonb)', h1, doc, '[]', '[]'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL the unguarded save can still be called (%)', t; END IF; n := n + 1;

  -- a reaction written in a rating reaches the safety queue
  UPDATE mymeal.meals SET status = 'served' WHERE id = m1;
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id, created_at) VALUES (m1, 'served', ck1, now() - interval '1 hour');
  t := pg_temp.as_user(cust1, format('select mymeal.rate_meal(%L, 2, %L, %L, %L, null)', m1, 'just_right', '{}', 'my throat is closing, went to hospital'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND type = 'allergy_safety';
  IF t <> 'ok' OR c <> 1 THEN RAISE EXCEPTION 'FAIL a reaction in a rating was missed (% %)', t, c; END IF; n := n + 1;

  -- no direct writes around the functions; support keeps its insert
  t := pg_temp.as_user(cust1, format('insert into mymeal.complaints (household_id, type) values (%L, %L)', h1, 'billing'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL a customer wrote a complaint directly (%)', t; END IF; n := n + 1;
  t := pg_temp.as_user(sup, format('insert into mymeal.complaints (household_id, type) values (%L, %L)', h1, 'billing'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL support can no longer add a complaint (%)', t; END IF; n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.households (owner_id, name) values (%L, %L)', cust1, 'Second'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL a second home was inserted directly (%)', t; END IF; n := n + 1;

  -- a meal added inside a pause stays paused
  INSERT INTO mymeal.service_pauses (household_id, start_date, end_date, created_by) VALUES (h1, today + 2, today + 3, cust1);
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES (m2, pl, today + 2, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  SELECT count(*) INTO c FROM mymeal.meals WHERE id = m2 AND status = 'skipped' AND skip_reason = 'paused';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL a meal inside a pause was scheduled'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

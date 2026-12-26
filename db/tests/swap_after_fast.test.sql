-- MYAI-061. A dish offered before a fast was added cannot be chosen after it. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; d date := mymeal.india_today(); ing text;
  cust uuid := gen_random_uuid(); h uuid := gen_random_uuid(); me uuid := gen_random_uuid(); r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  pl uuid := gen_random_uuid(); m uuid := gen_random_uuid(); o uuid := gen_random_uuid(); o2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.pick(p_uid uuid, p_offer uuid) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN PERFORM mymeal.choose_swap(p_offer); EXCEPTION WHEN OTHERS THEN res := SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test');
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (me, h, 'Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h, me, 'given', 'v0');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (r1, 'Old dal', 'e1', 'p1'), (r2, 'New dal', 'e1', 'p1');
  SELECT id INTO ing FROM mymeal.ingredients WHERE NOT upvas_allowed ORDER BY id LIMIT 1;
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (r1, ing, 100), (r2, ing, 100);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d + 5, d + 11, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES (m, pl, r1, d + 5, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m, me, 1);
  INSERT INTO mymeal.swap_offers (id, meal_id, recipe_id, portions) VALUES (o, m, r2, jsonb_build_object(me, 1));
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type, created_at) VALUES (me, 'date', d + 5, 'upvas_food', clock_timestamp());
  t := pg_temp.pick(cust, o);
  IF t = 'ok' OR (SELECT recipe_id FROM mymeal.meals WHERE id = m) = r2 THEN RAISE EXCEPTION 'FAIL a dish offered before the fast was accepted (%)', t; END IF; n := n + 1;
  DELETE FROM mymeal.fasting_days WHERE profile_id = me;
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = m;
  INSERT INTO mymeal.swap_offers (id, meal_id, recipe_id, portions) VALUES (o2, m, r2, jsonb_build_object(me, 1));
  t := pg_temp.pick(cust, o2);
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL an ordinary swap was refused: %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

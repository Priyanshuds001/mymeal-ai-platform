-- Spec 023: Accept, the note for the cook and the family's dish choice. Made-up home; everything is rolled back by the final RAISE.
-- A pass ends in "PASSED n assertions".
DO $t$
DECLARE
  n int := 0; t text; d date := mymeal.india_today();
  boss uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); ml uuid := gen_random_uuid(); ml2 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); o2 uuid := gen_random_uuid(); o3 uuid := gen_random_uuid();
  tok text := 'mocktoken' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.choose(p_tok text, p_meal uuid, p_opt text) RETURNS text LANGUAGE plpgsql AS $f$
  BEGIN PERFORM mymeal.family_choose(p_tok, p_meal, p_opt); RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR ' || SQLSTATE; END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, cook, cust, other]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = 'MOCK cook' WHERE id = cook;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'MOCK area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'MOCK home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'MOCK Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cust);
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, oil_level, spice, engine_version, prompt_version)
    SELECT x, 'MOCK dish ' || i, 'm', 10, 'low', 'mild', 'e', 'p' FROM unnest(ARRAY[r1, r2, r3]) WITH ORDINALITY u(x, i);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d, d + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at)
    VALUES (ml, pl, r1, d + 3, 'lunch', 'e', 'p', clock_timestamp()), (ml2, pl, r1, d + 1, 'lunch', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (ml, p, 1), (ml2, p, 1);

  -- Accept
  t := pg_temp.run(other, format('select mymeal.accept_meal(%L)::text', ml));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-ACP-03 (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.accept_meal(%L)::text', ml));
  t := pg_temp.run(cust, format('select count(*)::text from mymeal.meal_accepts where meal_id = %L', ml));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL AC-ACP-01 (%)', t; END IF; n := n + 1;
  t := pg_temp.run(other, format('select count(*)::text from mymeal.meal_accepts where meal_id = %L', ml));
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL another home reads accepts (%)', t; END IF; n := n + 1;

  -- the note for the cook
  t := pg_temp.run(other, format('select mymeal.set_cook_note(%L, ''x'')::text', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-NOTE-01 stranger wrote (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.set_cook_note(%L, repeat(''a'', 201))::text', h));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL AC-NOTE-01 too long (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.set_cook_note(%L, ''Less chilli please'')::text', h));
  IF pg_temp.run(cust, format('select mymeal.my_cook_note(%L)', h)) <> 'Less chilli please' THEN RAISE EXCEPTION 'FAIL AC-NOTE-01 (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.has_cook(%L)::text', h));
  IF t <> 'false' THEN RAISE EXCEPTION 'FAIL AC-MSG-01 no cook (%)', t; END IF; n := n + 1;
  INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status, meals, start_date) VALUES (h, cook, pl, 'active', '{lunch}', d);
  t := pg_temp.run(cust, format('select mymeal.has_cook(%L)::text', h));
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-MSG-01 cook (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cook, format('select (mymeal.cook_visit(%L) ->> ''note'')', ml2));
  IF t <> 'Less chilli please' THEN RAISE EXCEPTION 'FAIL AC-NOTE-02 (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.set_privacy_choice(%L, ''share_notes'', false)::text', h));
  t := pg_temp.run(cook, format('select coalesce(mymeal.cook_visit(%L) ->> ''note'', ''none'')', ml2));
  IF t <> 'none' THEN RAISE EXCEPTION 'FAIL AC-NOTE-02 switched off (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.request_export(%L)::text', h));
  t := pg_temp.run(cust, format('select mymeal.export_my_data(%L)::text', h));
  IF t NOT LIKE '%Less chilli please%' THEN RAISE EXCEPTION 'FAIL AC-NOTE-04 export (%)', left(t, 200); END IF; n := n + 1;
  IF pg_get_functiondef('mymeal.admin_erase_home'::regproc) NOT LIKE '%delete from mymeal.household_preferences%' THEN RAISE EXCEPTION 'FAIL AC-NOTE-04 erase'; END IF; n := n + 1;

  -- the family's dish choice
  INSERT INTO mymeal.family_links (household_id, token_hash, active, can_view, can_choose, can_rate, can_report, can_message, expires_at)
    VALUES (h, sha256(convert_to(tok, 'utf8')), true, true, true, true, true, true, now() + interval '1 day');
  INSERT INTO mymeal.swap_offers (id, meal_id, recipe_id, portions) VALUES (o2, ml, r2, jsonb_build_object(p, 1.5)), (o3, ml, r3, jsonb_build_object(p, 1));
  t := pg_temp.run(cust, format('select mymeal.admin_send_dish_choices(%L, ARRAY[%L]::uuid[])::text', ml, o2));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer sent choices (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.admin_choice_meals(%L)::text', h));
  IF t NOT LIKE '%' || ml::text || '%' THEN RAISE EXCEPTION 'FAIL AC-CHO-01 list (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.admin_send_dish_choices(%L, ''{}''::uuid[])::text', ml));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL no other dish (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.admin_send_dish_choices(%L, ARRAY[%L, %L]::uuid[])::text', ml, o2, o3));
  IF t LIKE 'ERR%' OR (SELECT options FROM mymeal.menu_options WHERE meal_id = ml) <> ARRAY['MOCK dish 1', 'MOCK dish 2', 'MOCK dish 3'] THEN RAISE EXCEPTION 'FAIL AC-CHO-01 send (%)', t; END IF; n := n + 1;
  t := pg_temp.choose(tok, ml, 'MOCK dish 9');
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL an unoffered dish (%)', t; END IF; n := n + 1;
  t := pg_temp.choose(tok, ml, 'MOCK dish 2');
  IF t <> 'ok' OR (SELECT recipe_id FROM mymeal.meals WHERE id = ml) <> r2 OR (SELECT portion FROM mymeal.meal_eaters WHERE meal_id = ml) <> 1.5 THEN RAISE EXCEPTION 'FAIL AC-CHO-02 (%)', t; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.meal_swaps WHERE meal_id = ml AND new_name = 'MOCK dish 2') OR NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = cook AND message LIKE 'The family chose%') THEN RAISE EXCEPTION 'FAIL AC-CHO-02/05 record'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.meal_accepts WHERE meal_id = ml) THEN RAISE EXCEPTION 'FAIL AC-ACP-02 still kept'; END IF; n := n + 1;
  t := pg_temp.choose(tok, ml, 'MOCK dish 1');
  IF t <> 'ok' OR (SELECT recipe_id FROM mymeal.meals WHERE id = ml) <> r1 THEN RAISE EXCEPTION 'FAIL changing back (%)', t; END IF; n := n + 1;
  INSERT INTO mymeal.allergies (profile_id, allergen, typed, confirmed) VALUES (p, 'peanut', false, true);
  t := pg_temp.choose(tok, ml, 'MOCK dish 3');
  IF t <> 'ERR 55000' OR (SELECT recipe_id FROM mymeal.meals WHERE id = ml) <> r1 THEN RAISE EXCEPTION 'FAIL AC-CHO-03 health changed (%)', t; END IF; n := n + 1;
  UPDATE mymeal.meals SET recipe_id = r3 WHERE id = ml;
  IF EXISTS (SELECT 1 FROM mymeal.menu_options WHERE meal_id = ml) THEN RAISE EXCEPTION 'FAIL AC-CHO-04 options stayed'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

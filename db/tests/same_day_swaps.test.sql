-- AC-PLN-51, AC-COOK-41. A dish can be swapped until the visit starts, and the family hears what ran low. Needs migrations 0001..0130. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; msg text; l timestamp := now() AT TIME ZONE 'Asia/Kolkata'; rc2 uuid := gen_random_uuid(); d date := mymeal.india_today(); a uuid; s uuid;
  ops uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid(); diet uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  m0 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, ck, ck2, cu, diet]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = ops;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id IN (ck, ck2);
  INSERT INTO mymeal.cook_profiles (user_id, verification_status, background_recorded) VALUES (ck, 'approved', true), (ck2, 'approved', true);
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'Home');
  INSERT INTO mymeal.household_addresses (household_id, address_line) VALUES (h, '12 Test Lane');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder, diet) VALUES (p, h, 'Asha', 'self', true, 'vegetarian'), (p2, h, 'Kid', 'child', false, 'vegetarian');
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu), (h, p2, 'given', '1', cu);
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Dal', 'e', 'p');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, confirmed_at) VALUES (pl, h, d - 3, d + 6, 'confirmed', 'e', 'p', now() - interval '4 days');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at)
    VALUES (m0, pl, rc, d, 'lunch', 'e', 'p', clock_timestamp()), (m1, pl, rc, d + 1, 'lunch', 'e', 'p', clock_timestamp()), (m3, pl, rc, d + 3, 'lunch', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m0, p, 1), (m1, p, 1), (m3, p2, 1);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, meals, start_date, visit_start, visit_end) VALUES (h, ck, 'accepted', ARRAY['lunch'], d - 3, '11:00', '12:00') RETURNING id INTO a;

  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc2, 'Khichdi', 'e', 'p');
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) VALUES (rc, 'toor_dal', 40);
  -- the visit is moved around the real clock, so this holds at any hour; the day follows the visit in case it is near midnight
  UPDATE mymeal.meals SET slot_date = (l + interval '2 minutes')::date WHERE id = m0;
  UPDATE mymeal.assignments SET visit_start = (l + interval '2 minutes')::time, visit_end = '23:59:59.9' WHERE id = a;
  INSERT INTO mymeal.stock_usage (meal_id, ingredient_id, household_id, grams, cook_id) VALUES (m0, 'toor_dal', h, 40, ck);

  t := pg_temp.run(cu, format('select closes_at from mymeal.plan_swap_times(%L) where meal_id = %L', pl, m0));
  IF t::timestamptz IS DISTINCT FROM ((l + interval '2 minutes')::timestamp AT TIME ZONE 'Asia/Kolkata') THEN RAISE EXCEPTION 'FAIL swap time: %', t; END IF; n := n + 1;
  t := pg_temp.run(ck2, format('select count(*) from mymeal.plan_swap_times(%L)', pl));
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL someone else reads the swap times: %', t; END IF; n := n + 1;
  t := pg_temp.run(cu, format('select mymeal.skip_meal(%L)::text', m0));
  IF t NOT LIKE 'ERR 23514%cut-off%' THEN RAISE EXCEPTION 'FAIL skipping must still close at 6 pm: %', t; END IF; n := n + 1;
  t := pg_temp.run(cu, format('select mymeal.set_portion(%L, %L, 0.75)::text', m0, p));
  IF t NOT LIKE 'ERR 23514%cut-off%' THEN RAISE EXCEPTION 'FAIL portions must still close at 6 pm: %', t; END IF; n := n + 1;

  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, portions, expires_at) VALUES (m0, rc2, '{}', now() + interval '1 hour') RETURNING id INTO s;
  t := pg_temp.run(cu, format('select mymeal.choose_swap(%L)::text', s));
  IF t LIKE 'ERR%' OR (SELECT recipe_id FROM mymeal.meals WHERE id = m0) <> rc2 THEN RAISE EXCEPTION 'FAIL swap just before the visit: %', t; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.stock_usage WHERE meal_id = m0) THEN RAISE EXCEPTION 'FAIL the old dish''s ingredients stay'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = ck AND message LIKE '%has changed. Check the visit before cooking.') THEN RAISE EXCEPTION 'FAIL the cook was not told'; END IF; n := n + 1;

  -- the visit has started
  UPDATE mymeal.meals SET slot_date = l::date WHERE id = m0;
  UPDATE mymeal.assignments SET visit_start = date_trunc('minute', l)::time WHERE id = a;
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, portions, expires_at) VALUES (m0, rc, '{}', now() + interval '1 hour') RETURNING id INTO s;
  t := pg_temp.run(cu, format('select mymeal.choose_swap(%L)::text', s));
  IF t NOT LIKE 'ERR 23514%cut-off%' THEN RAISE EXCEPTION 'FAIL swap after the visit started: %', t; END IF; n := n + 1;

  -- the log
  UPDATE mymeal.meals SET status = 'preparing' WHERE id = m0;
  IF pg_temp.run(cu, format('select coalesce(closes_at::text, ''none'') from mymeal.plan_swap_times(%L) where meal_id = %L', pl, m0)) <> 'none' THEN RAISE EXCEPTION 'FAIL a meal being cooked has a swap time'; END IF; n := n + 1;
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (m0, 'preparing', ck);
  t := pg_temp.run(ck, format('select mymeal.cook_save_log(%L, %L, %L)::text', gen_random_uuid(), m0,
    '{"made":[],"leftovers":[],"stock":[{"item":"Rice","level":"Finished"},{"item":"curd","level":"Low"},{"item":"Toor dal","level":"Full"},{"item":"moon dust","level":"Low"}],"tags":[]}'));
  SELECT string_agg(message, '|') INTO msg FROM mymeal.notifications WHERE user_id = cu AND message LIKE 'Your cook checked the stock at %';
  IF t LIKE 'ERR%' OR msg IS NULL OR msg NOT LIKE '%Finished: Rice, white. Low: Curd%' OR msg ~* 'dal|moon' THEN RAISE EXCEPTION 'FAIL stock message: % / %', t, msg; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_stock_check(%L, %L)::text', m0, '[{"item":"toor_dal","level":"Out"}]'));
  IF t <> '1' OR NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = cu AND message LIKE 'Your cook checked the stock at %Finished: Toor dal%') THEN RAISE EXCEPTION 'FAIL stock check message: %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_stock_check(%L, %L)::text', m0, '[{"item":"toor_dal","level":"In stock"}]'));
  IF t <> '1' OR (SELECT count(*) FROM mymeal.notifications WHERE user_id = cu AND message LIKE 'Your cook checked the stock at %') <> 2 THEN RAISE EXCEPTION 'FAIL a message with nothing low: %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

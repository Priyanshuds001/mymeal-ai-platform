-- MYAI-005 and 006. A paid plan can be renewed when it is about to end, and a pause credits only the days it stopped. Needs migrations 0001..0111. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; d date := mymeal.india_today(); a uuid; s uuid;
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

  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 70000, true), ('monthly', 250000, true) ON CONFLICT (kind) DO UPDATE SET price_paise = excluded.price_paise, active = true;
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, period_ends_on) VALUES (h, 'active', 'weekly', d - 1) RETURNING id INTO s;
  -- MYAI-005
  t := pg_temp.run(cu, format('select mymeal.begin_checkout(%L, ''weekly'')::text', h));
  IF t <> format('(%s,70000)', s) THEN RAISE EXCEPTION 'FAIL an ended plan cannot be renewed: %', t; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.subscriptions WHERE household_id = h) <> 1 THEN RAISE EXCEPTION 'FAIL the renewal made a second plan'; END IF; n := n + 1;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
  t := mymeal.record_payment_event('ev-1', s, 'captured', 70000, 'pay-1');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  IF t <> 'captured' OR (SELECT period_ends_on FROM mymeal.subscriptions WHERE id = s) <> d + 7 THEN RAISE EXCEPTION 'FAIL the renewal payment: % %', t, (SELECT period_ends_on FROM mymeal.subscriptions WHERE id = s); END IF; n := n + 1;
  -- just paid: paying again by mistake is refused
  IF pg_temp.run(cu, format('select mymeal.begin_checkout(%L, ''weekly'')::text', h)) NOT LIKE 'ERR 23505%' THEN RAISE EXCEPTION 'FAIL paid twice'; END IF; n := n + 1;
  -- another length chosen at renewal is the one charged
  UPDATE mymeal.subscriptions SET period_ends_on = d + 2 WHERE id = s;
  t := pg_temp.run(cu, format('select mymeal.begin_checkout(%L, ''monthly'')::text', h));
  IF t <> format('(%s,250000)', s) OR (SELECT next_plan_kind FROM mymeal.subscriptions WHERE id = s) <> 'monthly' THEN RAISE EXCEPTION 'FAIL renewing with another plan: %', t; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'paused', paused_from = d WHERE id = s;
  IF pg_temp.run(cu, format('select mymeal.begin_checkout(%L, ''weekly'')::text', h)) NOT LIKE 'ERR 23505%' THEN RAISE EXCEPTION 'FAIL a paused plan was renewed'; END IF; n := n + 1;
  -- MYAI-006: credit is the days not cooked. A change made after 6 pm cannot stop the next day.
  UPDATE mymeal.subscriptions SET status = 'active', paused_from = null, next_plan_kind = null, credit_days = 0, period_ends_on = d + 5 WHERE id = s;
  IF mymeal.first_open_day('2026-12-25 17:59+05:30') <> '2026-12-26' OR mymeal.first_open_day('2026-12-25 18:00+05:30') <> '2026-12-27' OR mymeal.first_open_day('2026-12-26 00:10+05:30') <> '2026-12-27' THEN
    RAISE EXCEPTION 'FAIL the first day a change can reach'; END IF; n := n + 1;
  PERFORM pg_temp.run(cu, format('select mymeal.pause_subscription(%L)::text', s));
  IF (SELECT paused_from FROM mymeal.subscriptions WHERE id = s) <> mymeal.first_open_day() THEN RAISE EXCEPTION 'FAIL the pause starts on a day still cooked'; END IF; n := n + 1;
  t := pg_temp.run(cu, format('select mymeal.resume_subscription(%L)::text', s));   -- nothing was missed
  IF t LIKE 'ERR%' OR (SELECT credit_days FROM mymeal.subscriptions WHERE id = s) <> 0 THEN RAISE EXCEPTION 'FAIL credit for no missed day'; END IF; n := n + 1;
  PERFORM pg_temp.run(cu, format('select mymeal.pause_subscription(%L)::text', s));
  UPDATE mymeal.subscriptions SET paused_from = paused_from - 2 WHERE id = s;   -- two days were not cooked
  t := pg_temp.run(cu, format('select mymeal.resume_subscription(%L)::text', s));
  IF t LIKE 'ERR%' OR (SELECT credit_days FROM mymeal.subscriptions WHERE id = s) <> 2 OR (SELECT period_ends_on FROM mymeal.subscriptions WHERE id = s) <> d + 7 THEN
    RAISE EXCEPTION 'FAIL two missed days gave % credit days', (SELECT credit_days FROM mymeal.subscriptions WHERE id = s); END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

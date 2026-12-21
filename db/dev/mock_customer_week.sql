-- DEV ONLY. Mock data so every customer screen can be tried with real-looking rows. Never run this against production data.
-- It moves the test household's first validated plan back 6 days so it covers today, puts it in progress, adds a mock cook (Sunita Rao,
-- zz-mock-cook@t.test), serves and confirms past meals, adds ratings, a subscription, notices, a complaint, a grocery list and Pantry stock.
-- Undo everything with mock_customer_week_cleanup.sql. Run once; it refuses to run twice.
DO $m$
DECLARE
  own uuid;  hh uuid;  prof uuid;  plan uuid;  cook uuid := 'aaaaaaaa-0000-4000-8000-0000000000c1';
  today date := mymeal.india_today();
  w numeric; hgt numeric; age numeric; sx text; act text; gl text; pace numeric;
  tdee numeric; kcal_goal numeric; prot_goal numeric; fat_goal numeric; carb_goal numeric;
  m record; d int; sidx int; share numeric; f numeric; frac numeric; srv timestamptz; res text; items jsonb;
  item_unav uuid; sub uuid; pay uuid; n int := 0;
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.as_svc(p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SET LOCAL ROLE service_role;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    RETURN r;
  END $f$;

  SELECT u.id, h.id INTO own, hh FROM mymeal.users u JOIN mymeal.households h ON h.owner_id = u.id WHERE u.role = 'customer' ORDER BY u.created_at DESC LIMIT 1;
  IF hh IS NULL THEN RAISE EXCEPTION 'no customer household to seed'; END IF;
  SELECT id, weight_kg, height_cm, coalesce(age_years, extract(year FROM age(birth_date))), sex, activity, goal, coalesce(pace_kg_per_week, 0)
    INTO prof, w, hgt, age, sx, act, gl, pace FROM mymeal.health_profiles WHERE household_id = hh ORDER BY is_account_holder DESC NULLS LAST, created_at LIMIT 1;
  SELECT id INTO plan FROM mymeal.meal_plans WHERE household_id = hh AND status = 'validated' ORDER BY start_date LIMIT 1;
  IF plan IS NULL OR EXISTS (SELECT 1 FROM mymeal.users WHERE id = cook) THEN RAISE EXCEPTION 'already seeded or no validated plan'; END IF;

  -- the person's goals, the same formula as lib/domain/targets.ts, so confirmed figures are believable
  tdee := (10 * w + 6.25 * hgt - 5 * age + CASE WHEN sx = 'male' THEN 5 ELSE -161 END)
          * CASE act WHEN 'sedentary' THEN 1.2 WHEN 'light' THEN 1.375 WHEN 'moderate' THEN 1.55 WHEN 'active' THEN 1.725 ELSE 1.9 END;
  kcal_goal := greatest(CASE WHEN sx = 'male' THEN 1500 ELSE 1200 END, CASE gl WHEN 'lose' THEN tdee - pace * 7700 / 7 WHEN 'gain' THEN tdee + pace * 7700 / 7 ELSE tdee END);
  prot_goal := CASE WHEN act = 'sedentary' THEN 1.2 ELSE 1.6 END * w;
  fat_goal := kcal_goal * 0.25 / 9;
  carb_goal := (kcal_goal - prot_goal * 4 - fat_goal * 9) / 4;

  -- the mock cook
  INSERT INTO auth.users (id, instance_id, aud, role, email, created_at, updated_at)
    VALUES (cook, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zz-mock-cook@t.test', now(), now());
  INSERT INTO mymeal.users (id, role, full_name, active) VALUES (cook, 'cook', 'Sunita Rao', true)
    ON CONFLICT (id) DO UPDATE SET role = 'cook', full_name = 'Sunita Rao', active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (cook, 'approved')
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', suspended = false;

  -- the plan: back 6 days, in progress, with the cook assigned
  -- the test plan was left paused (every meal skipped as paused); un-pause it for the mock week. The cleanup puts the pause back.
  UPDATE mymeal.meals SET status = 'scheduled', skip_reason = NULL WHERE plan_id = plan AND status = 'skipped' AND skip_reason = 'paused';
  UPDATE mymeal.meals SET slot_date = slot_date - 6 WHERE plan_id = plan;
  UPDATE mymeal.meal_plans SET start_date = start_date - 6, end_date = end_date - 6, status = 'in_progress', confirmed_at = now() - interval '7 days', confirmed_by = own WHERE id = plan;
  INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status, visit_times, start_date, meals, visit_start, visit_end)
    VALUES (hh, cook, plan, 'accepted', '11:00 am and 6:30 pm', today - 5, ARRAY['breakfast','lunch','snack','dinner'], '11:00', '18:30');

  -- served meals, confirmations and ratings
  FOR m IN SELECT id, slot, slot_date FROM mymeal.meals WHERE plan_id = plan ORDER BY slot_date, CASE slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'snack' THEN 3 ELSE 4 END LOOP
    d := today - m.slot_date;
    sidx := CASE m.slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'snack' THEN 3 ELSE 4 END;
    share := CASE m.slot WHEN 'breakfast' THEN 0.24 WHEN 'lunch' THEN 0.34 WHEN 'snack' THEN 0.12 ELSE 0.30 END;
    IF d > 0 OR (d = 0 AND m.slot IN ('breakfast', 'lunch')) THEN
      srv := least((m.slot_date + CASE m.slot WHEN 'breakfast' THEN time '08:30' WHEN 'lunch' THEN time '13:00' WHEN 'snack' THEN time '17:00' ELSE time '20:00' END) AT TIME ZONE 'Asia/Kolkata', now() - interval '30 minutes');
      UPDATE mymeal.meals SET status = 'served' WHERE id = m.id;
      INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id, created_at) VALUES (m.id, 'served', cook, srv);
      f := 0.92 + ((d * 7 + sidx * 3) % 9) * 0.02;
      frac := CASE WHEN m.slot = 'snack' AND d % 2 = 1 THEN 0.5 ELSE 1 END;
      IF (d = 0 AND m.slot = 'lunch') OR d = 3 OR (d = 4 AND m.slot = 'dinner') THEN
        NULL;                                              -- not confirmed: today's lunch stays open to confirm; one whole day and one dinner are "not logged"
      ELSIF d = 2 AND m.slot = 'lunch' THEN
        INSERT INTO mymeal.consumption_logs (meal_id, profile_id, outcome, source, kcal, protein_g, carbs_g, fat_g, logged_at) VALUES (m.id, prof, 'skipped', 'verified', 0, 0, 0, 0, srv + interval '2 hours');
      ELSE
        INSERT INTO mymeal.consumption_logs (meal_id, profile_id, outcome, source, kcal, protein_g, carbs_g, fat_g, logged_at)
          VALUES (m.id, prof, CASE WHEN frac < 1 THEN 'partial' ELSE 'full' END, 'verified', round(kcal_goal * share * f * frac), round(prot_goal * share * f * frac * 0.92, 1), round(carb_goal * share * f * frac, 1), round(fat_goal * share * f * frac, 1), srv + interval '2 hours');
        n := n + 1;
      END IF;
      IF m.slot IN ('lunch', 'dinner') AND d IN (1, 2, 4, 5) AND NOT (d = 2 AND m.slot = 'lunch') THEN
        INSERT INTO mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment, created_at, updated_at)
          VALUES (m.id, hh, cook, CASE WHEN d = 4 THEN 3 WHEN d % 2 = 0 THEN 5 ELSE 4 END, CASE WHEN d = 4 THEN 'too_little' ELSE 'just_right' END,
                  CASE WHEN d = 5 THEN ARRAY['on_time','clean_kitchen','followed_recipe'] ELSE ARRAY['on_time','clean_kitchen'] END,
                  CASE WHEN d = 4 THEN 'A little salty today.' ELSE NULL END, srv + interval '3 hours', srv + interval '3 hours');
      END IF;
    END IF;
  END LOOP;

  -- subscription, one captured payment and its invoice (mock gateway references; no card or UPI details are stored)
  IF NOT EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE household_id = hh) THEN
    INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, is_trial, period_ends_on, payment_label, gateway_ref)
      VALUES (hh, 'active', 'monthly', false, today + 20, 'UPI', 'mock_sub') RETURNING id INTO sub;
    INSERT INTO mymeal.payments (subscription_id, amount_paise, status, gateway_ref) VALUES (sub, 299900, 'captured', 'mock_pay') RETURNING id INTO pay;
    INSERT INTO mymeal.invoices (payment_id, invoice_number, gateway_ref) VALUES (pay, 'MOCK-0001', 'mock_inv');
  END IF;

  -- notices: Today, Yesterday and Earlier, some read
  INSERT INTO mymeal.notifications (user_id, message, channel, kind, target, created_at, read_at) VALUES
    (own, 'Lunch was served. Tell us what you ate.', 'in_app', 'meal', 'today', now() - interval '40 minutes', NULL),
    (own, 'Your plan for 24 to 30 December is ready to review.', 'in_app', 'plan', 'plan', now() - interval '3 hours', NULL),
    (own, 'Your calories were on target yesterday.', 'in_app', 'nutrition', 'nutrition', now() - interval '1 day 2 hours', now() - interval '1 day'),
    (own, 'Sunita Rao accepted your home and starts on Wednesday.', 'in_app', 'cook', 'my_plan', now() - interval '5 days', now() - interval '5 days'),
    (own, 'Your payment was received. Thank you.', 'in_app', 'payment', 'subscription', now() - interval '6 days', now() - interval '6 days');

  -- support: one open complaint and one past cook-change request
  INSERT INTO mymeal.complaints (household_id, type, category, priority, detail, opened_by, source, meal_label)
    VALUES (hh, 'food_quality', 'quality', 'normal', 'MOCK: the dal was cold at lunch yesterday.', own, 'customer', 'Lunch yesterday');
  INSERT INTO mymeal.change_requests (household_id, requested_by, reason, status, decided_at) VALUES (hh, own, 'MOCK: I would like a cook who is closer to my area.', 'declined', now() - interval '3 days');

  -- grocery list for what is still to cook (today and after), one item bought, one unavailable with a proposed swap, and Pantry stock
  SELECT jsonb_agg(jsonb_build_object('ingredient_id', ingredient_id, 'grams', g)) INTO items FROM (
    SELECT ri.ingredient_id, round(sum(ri.grams) * 4) AS g FROM mymeal.meals mm JOIN mymeal.recipe_ingredients ri ON ri.recipe_id = mm.recipe_id
    WHERE mm.plan_id = plan AND mm.slot_date >= today GROUP BY ri.ingredient_id ORDER BY sum(ri.grams) DESC LIMIT 14) s;
  res := pg_temp.as_user(own, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)', hh, plan, items::text));
  RAISE NOTICE 'save_grocery_list: %', res;
  SELECT i.id INTO item_unav FROM mymeal.grocery_items i WHERE i.household_id = hh ORDER BY (i.ingredient_id = 'paneer') DESC, i.grams DESC LIMIT 1;
  res := pg_temp.as_user(own, format('select mymeal.set_item_state(%L, %L)', (SELECT id FROM mymeal.grocery_items WHERE household_id = hh AND id <> item_unav ORDER BY grams DESC LIMIT 1), 'mark_ready'));
  RAISE NOTICE 'mark_ready: %', res;
  res := pg_temp.as_user(own, format('select mymeal.set_item_state(%L, %L)', item_unav, 'mark_unavailable'));
  RAISE NOTICE 'mark_unavailable: %', res;
  res := pg_temp.as_svc(format('select mymeal.propose_grocery_swap(%L, %L, 700, %L)', item_unav, 'tofu', 'Allergen check passed, protein 33 g per serving'));
  RAISE NOTICE 'propose_grocery_swap: %', res;
  res := pg_temp.as_svc(format('select mymeal.record_stock_check(%L, %L, %L::jsonb)', hh, cook,
    (SELECT jsonb_agg(jsonb_build_object('ingredient_id', ingredient_id, 'level', lv, 'left', lf)) FROM (
       SELECT ingredient_id, (ARRAY['full','half','low','finished'])[row_number() OVER (ORDER BY grams DESC)] AS lv, (ARRAY['about 1 kg','about half a jar','a little','none'])[row_number() OVER (ORDER BY grams DESC)] AS lf
       FROM mymeal.grocery_items WHERE household_id = hh ORDER BY grams DESC LIMIT 4) q)::text));
  RAISE NOTICE 'record_stock_check: %', res;
  RAISE NOTICE 'seeded % confirmations for household %', n, hh;
END
$m$;

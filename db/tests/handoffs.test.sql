-- Who is told what, across the customer, cook and admin apps. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; bad text := ''; t text; d date := mymeal.india_today(); lv uuid;
  boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); a uuid; cp uuid;
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'none'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.told(p_uid uuid, p_like text) RETURNS boolean LANGUAGE sql AS
    $f$ select exists (select 1 from mymeal.notifications where user_id = p_uid and message like p_like) $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ck, ck2, cu]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = CASE WHEN id = ck THEN 'MOCK one' ELSE 'MOCK two' END WHERE id IN (ck, ck2);
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck, 'MOCK area', 'approved'), (ck2, 'MOCK area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cu, 'MOCK home', 'MOCK area');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'MOCK Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu);
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, oil_level, spice, engine_version, prompt_version)
    SELECT x, 'MOCK dish ' || i, 'm', 10, 'low', 'mild', 'e', 'p' FROM unnest(ARRAY[r1, r2]) WITH ORDINALITY u(x, i);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d, d + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at) VALUES (m1, pl, r1, d + 1, 'lunch', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1, p, 1);
  PERFORM pg_temp.run(boss, format('select mymeal.assign_home(%L, %L::jsonb, %L::date, null, %L, %L)::text', h, '[{"meal":"lunch","visitStart":"11:00","visitEnd":"12:00"}]', d, ck, 'MOCK override'));
  SELECT id INTO a FROM mymeal.assignments WHERE household_id = h AND status <> 'cancelled' LIMIT 1;
  PERFORM pg_temp.run(ck, format('select mymeal.respond_assignment(%L, true)::text', a));

  t := pg_temp.run(cu, 'select visit_times from mymeal.my_cook()');
  IF t = '11:00 am to 12:00 pm' THEN n := n + 1; ELSE bad := bad || ' [visit time ' || t || ']'; END IF;
  -- a second meal has its own window: the home sees both visits
  INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (h, ck, 'accepted', d, ARRAY['dinner'], '18:30', '19:30');
  t := pg_temp.run(cu, 'select visit_times from mymeal.my_cook()');
  IF t = '11:00 am and 6:30 pm' THEN n := n + 1; ELSE bad := bad || ' [two visits ' || t || ']'; END IF;
  DELETE FROM mymeal.assignments WHERE household_id = h AND meals = ARRAY['dinner'];

  UPDATE mymeal.meals SET recipe_id = r2 WHERE id = m1;
  IF pg_temp.told(ck, 'The lunch on % has changed%') THEN n := n + 1; ELSE bad := bad || ' [dish change]'; END IF;

  -- leave: the home hears of it, then of the cover; the cover cook can report a safety problem
  INSERT INTO mymeal.cook_leave (cook_id, day, reason, status) VALUES (ck, d + 1, 'Family', 'requested') RETURNING id INTO lv;
  t := pg_temp.run(boss, format('select mymeal.decide_cook_leave(%L, true)::text', lv));
  IF pg_temp.told(cu, 'Your cook is on leave on %') THEN n := n + 1; ELSE bad := bad || ' [leave ' || t || ']'; END IF;
  t := pg_temp.run(boss, format('select mymeal.cover_cook_leave(%L, %L, %L)::text', lv, a, ck2));
  IF pg_temp.told(ck2, 'You are covering%') AND pg_temp.told(cu, 'Another cook is coming%MOCK two.') THEN n := n + 1; ELSE bad := bad || ' [cover ' || t || ']'; END IF;
  t := pg_temp.run(ck2, 'select mymeal.cook_homes()::text');
  IF t LIKE '%' || h::text || '%' THEN n := n + 1; ELSE bad := bad || ' [cover cook homes ' || t || ']'; END IF;
  t := pg_temp.run(ck2, format('select mymeal.raise_cook_report(''safety'', ''MOCK gas smell'', %L)::text', h));
  IF t NOT LIKE 'ERR%' THEN n := n + 1; ELSE bad := bad || ' [cover safety report ' || t || ']'; END IF;

  t := pg_temp.run(cu, format('select mymeal.raise_complaint(%L, ''late_meal'', null, ''MOCK own complaint text'')::text', h));
  SELECT id INTO cp FROM mymeal.complaints WHERE household_id = h AND opened_by = cu;
  t := pg_temp.run(boss, format('select mymeal.close_complaint(%L, ''MOCK note'')::text', cp));
  IF pg_temp.told(cu, 'Your complaint #% is closed.') THEN n := n + 1; ELSE bad := bad || ' [closed ' || t || ']'; END IF;

  -- a hold reaches the cook and the home, without saying why
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = pl;
  IF pg_temp.told(ck, 'Some meals are on hold%') AND pg_temp.told(cu, 'Some meals are on hold%') THEN n := n + 1; ELSE bad := bad || ' [hold]'; END IF;
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = pl;

  -- payment: only enforced when the switch is on
  t := (SELECT count(*)::text FROM mymeal.cook_meals(ck, d));
  UPDATE mymeal.billing_settings SET enforce_access = true;
  IF NOT EXISTS (SELECT 1 FROM mymeal.cook_meals(ck, d + 2)) AND NOT mymeal.meals_paid(h, d) THEN n := n + 1; ELSE bad := bad || ' [unpaid still cooked]'; END IF;
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, is_trial, trial_ends_on) VALUES (h, 'active', null, true, d + 3);
  IF mymeal.meals_paid(h, d + 3) AND NOT mymeal.meals_paid(h, d + 4) THEN n := n + 1; ELSE bad := bad || ' [trial end]'; END IF;
  UPDATE mymeal.billing_settings SET enforce_access = false;
  IF mymeal.meals_paid(h, d + 40) THEN n := n + 1; ELSE bad := bad || ' [switch off]'; END IF;

  -- the cook reads what the home has bought and sent; the customer cannot use the cook's reader
  INSERT INTO mymeal.grocery_lists (household_id, plan_id, sent_to_cook_at) VALUES (h, pl, now()) ON CONFLICT (plan_id) DO UPDATE SET sent_to_cook_at = now();
  INSERT INTO mymeal.grocery_items (list_id, household_id, ingredient_id, grams, state)
    SELECT l.id, h, (SELECT id FROM mymeal.ingredients ORDER BY id LIMIT 1), 250, 'ready' FROM mymeal.grocery_lists l WHERE l.plan_id = pl;
  t := pg_temp.run(ck, 'select mymeal.cook_ready_items()::text');
  IF t LIKE '%MOCK home%' AND t LIKE '%250%' THEN n := n + 1; ELSE bad := bad || ' [ready items ' || t || ']'; END IF;
  t := pg_temp.run(cu, 'select mymeal.cook_ready_items()::text');
  IF t LIKE 'ERR%' THEN n := n + 1; ELSE bad := bad || ' [customer reads cook list ' || t || ']'; END IF;

  t := pg_temp.run(boss, format('select mymeal.replace_cook(%L, %L, %L::date, ''MOCK reason'')::text', a, ck2, d + 3));
  IF pg_temp.told(cu, 'Your cook changes from %') AND pg_temp.told(ck, 'Your visits to home % end before %') THEN n := n + 1; ELSE bad := bad || ' [replace ' || t || ']'; END IF;

  t := pg_temp.run(boss, format('select mymeal.suspend_cook(%L, ''MOCK reason'', null)::text', ck));
  IF pg_temp.told(cu, 'Your cook is not available%') THEN n := n + 1; ELSE bad := bad || ' [suspend ' || t || ']'; END IF;

  -- the dashboard lists a home until its suspended cook is replaced
  t := pg_temp.run(boss, 'select (mymeal.admin_queue() -> ''needNewCook'')::text');
  IF t NOT LIKE '%' || h::text || '%' THEN n := n + 1; ELSE bad := bad || ' [already replaced but listed]'; END IF;
  PERFORM pg_temp.run(boss, format('select mymeal.suspend_cook(%L, ''MOCK reason'', null)::text', ck2));
  t := pg_temp.run(boss, 'select (mymeal.admin_queue() -> ''needNewCook'')::text');
  IF t LIKE '%' || h::text || '%' THEN n := n + 1; ELSE bad := bad || ' [needs a cook ' || t || ']'; END IF;

  -- a reviewed plan is announced and leaves the queue
  UPDATE mymeal.meal_plans SET status = 'pending_dietitian_review', medical_flag = true WHERE id = pl;
  t := pg_temp.run(boss, format('select mymeal.admin_review_decide(%L, ''approved'', null, %L::timestamptz)::text', pl, (SELECT last_change_at FROM mymeal.meal_plans WHERE id = pl)));
  IF pg_temp.told(cu, 'Your plan has been checked%') THEN n := n + 1; ELSE bad := bad || ' [review ' || t || ']'; END IF;
  t := pg_temp.run(boss, 'select (mymeal.admin_queue() -> ''plansWaiting'')::text');
  IF t NOT LIKE '%' || pl::text || '%' THEN n := n + 1; ELSE bad := bad || ' [approved plan still queued]'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED (% passed):%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

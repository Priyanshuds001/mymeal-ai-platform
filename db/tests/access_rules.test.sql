-- Spec 008 and 023: what a cook, a customer and a family link may not do. Made-up data; the final RAISE rolls everything back.
-- A pass ends in "PASSED n assertions"; otherwise every failed rule is listed.
DO $t$
DECLARE
  n int := 0; bad text := ''; t text; d date := mymeal.india_today();
  boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  m5 uuid := gen_random_uuid(); o uuid := gen_random_uuid(); a uuid; tok text := 'mocktoken' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'none'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ck, ck2, cu]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = CASE WHEN id = ck THEN 'MOCK old' ELSE 'MOCK new' END WHERE id IN (ck, ck2);
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck, 'MOCK area', 'approved'), (ck2, 'MOCK area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name, area, flat) VALUES (h, cu, 'MOCK home', 'MOCK area', 'MOCK flat');
  INSERT INTO mymeal.household_addresses (household_id, address_line) VALUES (h, 'MOCK address');
  INSERT INTO mymeal.household_preferences (household_id, cook_note, planner_notes) VALUES (h, 'MOCK note', 'MOCK staff note');
  INSERT INTO mymeal.privacy_choices (household_id, choice, is_on) VALUES (h, 'share_notes', false);
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'MOCK Asha', 'self', true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cu);
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, oil_level, spice, engine_version, prompt_version)
    SELECT x, 'MOCK dish ' || i, 'm', 10, 'low', 'mild', 'e', 'p' FROM unnest(ARRAY[r1, r2]) WITH ORDINALITY u(x, i);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d, d + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, engine_version, prompt_version, checked_at) VALUES (m5, pl, r1, d + 5, 'dinner', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m5, p, 1);
  PERFORM pg_temp.run(boss, format('select mymeal.assign_home(%L, %L::jsonb, %L::date, null, %L, %L)::text', h, '[{"meal":"lunch","visitStart":"11:00","visitEnd":"12:00"}]', d, ck, 'MOCK override'));
  SELECT id INTO a FROM mymeal.assignments WHERE household_id = h AND status <> 'cancelled' LIMIT 1;

  -- 2: before accepting, nothing about the home is readable directly
  t := pg_temp.run(ck, format('select flat from mymeal.households where id = %L', h));
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [2 home row before accept]'; END IF;
  t := pg_temp.run(ck, format('select medical_flag::text from mymeal.meal_plans where id = %L', pl));
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [2 plan row before accept]'; END IF;
  PERFORM pg_temp.run(ck, format('select mymeal.respond_assignment(%L, true)::text', a));
  t := pg_temp.run(ck, 'select mymeal.cook_jobs()::text');
  IF t LIKE '%MOCK home%' THEN n := n + 1; ELSE bad := bad || ' [accepted cook lost the job list]'; END IF;

  -- 6: the note and staff notes are not readable directly
  t := pg_temp.run(ck, format('select cook_note || planner_notes from mymeal.household_preferences where household_id = %L', h));
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [6 note read directly]'; END IF;

  -- 1: no direct writes to meals or their events
  t := pg_temp.run(ck, format('with u as (update mymeal.meals set status = ''served'' where id = %L returning status) select status from u', m5));
  IF (SELECT status FROM mymeal.meals WHERE id = m5) = 'scheduled' THEN n := n + 1; ELSE bad := bad || ' [1 marked served]'; END IF;
  t := pg_temp.run(ck, format('with i as (insert into mymeal.meal_status_events (meal_id, status, actor_id) values (%L, ''served'', %L) returning status) select status from i', m5, ck));
  IF t LIKE 'ERR%' THEN n := n + 1; ELSE bad := bad || ' [1 wrote a served event]'; END IF;
  UPDATE mymeal.meals SET status = 'scheduled' WHERE id = m5;

  -- 5: a cook's report about a home is not shown to the home, and does not use up its complaints
  PERFORM pg_temp.run(ck, format('select mymeal.raise_cook_report(''household'', ''MOCK private report'', %L)::text', h));
  t := pg_temp.run(cu, format('select coalesce(string_agg(x.detail, '',''), ''none'') from mymeal.my_complaints(%L) x', h));
  IF t NOT LIKE '%MOCK private report%' THEN n := n + 1; ELSE bad := bad || ' [5 report shown to home]'; END IF;
  t := pg_temp.run(cu, format('select mymeal.raise_complaint(%L, ''late_meal'', null, ''MOCK own complaint text'')::text', h));
  t := pg_temp.run(cu, format('select coalesce(string_agg(x.detail, '',''), ''none'') from mymeal.my_complaints(%L) x', h));
  IF t LIKE '%MOCK own complaint%' THEN n := n + 1; ELSE bad := bad || ' [own complaint missing]'; END IF;

  -- 7: a fast marked after the dishes were offered closes the choice
  INSERT INTO mymeal.family_links (household_id, token_hash, active, can_view, can_choose, can_rate, can_report, can_message, expires_at)
    VALUES (h, sha256(convert_to(tok, 'utf8')), true, true, true, true, true, true, now() + interval '1 day');
  INSERT INTO mymeal.swap_offers (id, meal_id, recipe_id, portions) VALUES (o, m5, r2, jsonb_build_object(p, 1));
  PERFORM pg_temp.run(boss, format('select mymeal.admin_send_dish_choices(%L, ARRAY[%L]::uuid[])::text', m5, o));
  INSERT INTO mymeal.fasting_days (profile_id, kind, on_date, fasting_type, created_at) VALUES (p, 'date', d + 5, 'upvas_food', clock_timestamp());
  BEGIN PERFORM mymeal.family_choose(tok, m5, 'MOCK dish 2'); bad := bad || ' [7 picked on a new fast day]'; EXCEPTION WHEN OTHERS THEN n := n + 1; END;
  t := pg_temp.run(boss, format('select mymeal.admin_choice_meals(%L)::text', h));
  IF t NOT LIKE '%' || m5::text || '%' THEN n := n + 1; ELSE bad := bad || ' [7 new fast day still offered]'; END IF;

  -- 4: a replaced cook loses the home; the customer does not see them
  UPDATE mymeal.assignments SET start_date = d - 10 WHERE id = a;
  PERFORM pg_temp.run(boss, format('select mymeal.replace_cook(%L, %L, %L::date, ''MOCK reason'')::text', a, ck2, d));
  t := pg_temp.run(ck, format('select address_line from mymeal.household_addresses where household_id = %L', h));
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [4 old cook reads address]'; END IF;
  t := pg_temp.run(cu, 'select cook_name from mymeal.my_cook()');
  IF t <> 'MOCK old' THEN n := n + 1; ELSE bad := bad || ' [4 customer still sees old cook]'; END IF;
  t := pg_temp.run(ck, 'select mymeal.cook_jobs()::text');
  IF t NOT LIKE '%MOCK home%' THEN n := n + 1; ELSE bad := bad || ' [4 ended job still listed]'; END IF;

  -- 3: a suspended cook is not the customer's cook, cannot accept, reads nothing
  PERFORM pg_temp.run(boss, format('select mymeal.suspend_cook(%L, ''MOCK reason'', null)::text', ck2));
  SELECT id INTO a FROM mymeal.assignments WHERE household_id = h AND cook_id = ck2 AND status = 'requested' LIMIT 1;
  t := pg_temp.run(ck2, format('select mymeal.respond_assignment(%L, true)::text', a));
  IF t LIKE 'ERR%' THEN n := n + 1; ELSE bad := bad || ' [3 suspended cook accepted]'; END IF;
  -- accepted before the suspension
  UPDATE mymeal.cook_profiles SET suspended = false WHERE user_id = ck2;
  PERFORM pg_temp.run(ck2, format('select mymeal.respond_assignment(%L, true)::text', a));
  UPDATE mymeal.cook_profiles SET suspended = true WHERE user_id = ck2;
  t := pg_temp.run(cu, 'select cook_name from mymeal.my_cook()');
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [3 customer sees suspended cook]'; END IF;
  t := pg_temp.run(cu, format('select mymeal.has_cook(%L)::text', h));
  IF t = 'false' THEN n := n + 1; ELSE bad := bad || ' [3 has_cook for suspended]'; END IF;
  t := pg_temp.run(ck2, format('select address_line from mymeal.household_addresses where household_id = %L', h));
  IF t = 'none' THEN n := n + 1; ELSE bad := bad || ' [3 suspended cook reads address]'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED (% passed):%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

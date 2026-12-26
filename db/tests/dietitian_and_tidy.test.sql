-- 0129: a dietitian can be invited, and old dish ideas are cleared every day. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; t text; j jsonb; tag text := substr(gen_random_uuid()::text, 1, 8);
  boss uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); diet2 uuid := gen_random_uuid(); o uuid := gen_random_uuid();
  hp uuid := gen_random_uuid(); at0 timestamptz; h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  r_used uuid := gen_random_uuid(); r_old uuid := gen_random_uuid(); r_sent uuid := gen_random_uuid(); r_new uuid := gen_random_uuid(); r_live uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (boss, 'boss-' || tag || '@t.test', now()), (ops, 'ops-' || tag || '@t.test', now()), (o, 'o-' || tag || '@t.test', now());
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin' WHERE id = boss;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'operations' WHERE id = ops;

  -- ===== a dietitian is invited, by a super admin only =====
  t := pg_temp.run(ops, format('select mymeal.invite_staff(%L, ''dietitian'')::text', 'd-' || tag || '@t.test'));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations invited a dietitian (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.invite_staff(%L, ''cook'')::text', 'd-' || tag || '@t.test'));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL an unknown role was invited (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.invite_staff(%L, ''dietitian'')::text', 'd-' || tag || '@t.test'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL the invite was refused (%)', t; END IF; n := n + 1;
  PERFORM pg_temp.run(boss, format('select mymeal.invite_staff(%L, ''dietitian'')::text', 'd2-' || tag || '@t.test'));

  -- the role comes when the address is confirmed, whether at once or later
  INSERT INTO auth.users (id, email) VALUES (diet, 'd-' || tag || '@t.test');
  IF (SELECT role FROM mymeal.users WHERE id = diet) <> 'customer' THEN RAISE EXCEPTION 'FAIL a role before the address was confirmed'; END IF; n := n + 1;
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = diet;
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (diet2, 'd2-' || tag || '@t.test', now());
  IF (SELECT count(*) FROM mymeal.users WHERE id IN (diet, diet2) AND role = 'dietitian' AND admin_role IS NULL) <> 2 THEN RAISE EXCEPTION 'FAIL no dietitian account'; END IF; n := n + 1;

  -- reviews plans, and nothing else
  IF pg_temp.run(diet, 'select mymeal.can(''read_health'')::text') <> 'true' OR pg_temp.run(diet, 'select mymeal.can(''manage_team'')::text') <> 'false'
     OR pg_temp.run(diet, 'select mymeal.is_admin()::text') <> 'false' THEN RAISE EXCEPTION 'FAIL powers of a dietitian'; END IF; n := n + 1;

  -- on the team page, where the role can be changed and the person turned off
  j := pg_temp.run(boss, 'select mymeal.admin_team()::text')::jsonb;
  IF NOT j -> 'members' @> jsonb_build_array(jsonb_build_object('id', diet, 'role', 'dietitian')) THEN RAISE EXCEPTION 'FAIL not on the team page'; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.change_admin_role(%L, ''support'')::text', diet));
  IF t LIKE 'ERR%' OR NOT EXISTS (SELECT 1 FROM mymeal.users WHERE id = diet AND role = 'admin' AND admin_role = 'support') THEN RAISE EXCEPTION 'FAIL dietitian to support (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.change_admin_role(%L, ''dietitian'')::text', diet));
  IF t LIKE 'ERR%' OR NOT EXISTS (SELECT 1 FROM mymeal.users WHERE id = diet AND role = 'dietitian' AND admin_role IS NULL) THEN RAISE EXCEPTION 'FAIL support to dietitian (%)', t; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE subject_user_id = diet AND action = 'admin_role_changed' AND details = '{"from": "support", "to": "dietitian"}') THEN RAISE EXCEPTION 'FAIL role change not logged'; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.change_admin_role(%L, ''support'')::text', o));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL a customer became staff (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.set_user_active(%L, false)::text', diet));
  IF t LIKE 'ERR%' OR pg_temp.run(diet, 'select mymeal.can(''read_health'')::text') <> 'false' THEN RAISE EXCEPTION 'FAIL turned off (%)', t; END IF; n := n + 1;

  -- ===== old dish ideas are cleared; every dish something still points at stays =====
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, o, 'MOCK');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version, created_at) SELECT x, 'Dish ' || x, 't', 't', now() - interval '3 days' FROM unnest(ARRAY[r_used, r_old, r_sent, r_live]) x;
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (r_new, 'New', 't', 't');
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) SELECT r_old, id, 10 FROM mymeal.ingredients LIMIT 1;
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, mymeal.india_today() + 3, mymeal.india_today() + 9, 'draft', 't', 't');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, recipe_id, engine_version, prompt_version) VALUES (m, pl, mymeal.india_today() + 3, 'lunch', r_used, 't', 't');
  INSERT INTO mymeal.swap_offers (meal_id, recipe_id, expires_at) VALUES (m, r_used, now() - interval '2 days'), (m, r_old, now() - interval '2 days'), (m, r_sent, now() - interval '2 days'), (m, r_live, now() + interval '5 minutes');
  INSERT INTO mymeal.menu_options (meal_id, options, picks) VALUES (m, ARRAY['a', 'b'], jsonb_build_array(jsonb_build_object('name', 'a', 'recipeId', r_sent), jsonb_build_object('name', 'b', 'recipeId', r_used)));
  j := mymeal.daily_billing();
  IF NOT j ? 'tidied' THEN RAISE EXCEPTION 'FAIL the daily job does not tidy (%)', j; END IF; n := n + 1;
  IF (SELECT array_agg(recipe_id) FROM mymeal.swap_offers WHERE meal_id = m) <> ARRAY[r_live] THEN RAISE EXCEPTION 'FAIL offers left'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.recipes WHERE id = r_old) OR EXISTS (SELECT 1 FROM mymeal.recipe_ingredients WHERE recipe_id = r_old) THEN RAISE EXCEPTION 'FAIL an unused dish stayed'; END IF; n := n + 1;
  IF (SELECT count(*) FROM mymeal.recipes WHERE id IN (r_used, r_sent, r_live, r_new)) <> 4 THEN RAISE EXCEPTION 'FAIL a dish still needed was removed'; END IF; n := n + 1;
  IF has_function_privilege('authenticated', 'mymeal.tidy_dish_ideas()', 'execute') OR has_function_privilege('anon', 'mymeal.tidy_dish_ideas()', 'execute') THEN RAISE EXCEPTION 'FAIL anyone can tidy'; END IF; n := n + 1;

  -- ===== a new name is not a change of health details; a new weight, or a name together with a diet, is =====
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (hp, h, 'Me', 'self', true);
  SELECT health_changed_at INTO at0 FROM mymeal.health_profiles WHERE id = hp;
  t := pg_temp.run(o, format('update mymeal.health_profiles set name = ''Neha'' where id = %L returning name', hp));
  IF t <> 'Neha' OR (SELECT health_changed_at FROM mymeal.health_profiles WHERE id = hp) <> at0 THEN RAISE EXCEPTION 'FAIL a new name moved the health time (%)', t; END IF; n := n + 1;
  IF mymeal.health_facts(h)::text LIKE '%Neha%' THEN RAISE EXCEPTION 'FAIL a name counts as a health fact'; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, purpose, recorded_by) VALUES (h, hp, 'given', 't', 'plan_meals', o);
  UPDATE mymeal.health_profiles SET name = 'Asha', diet = 'vegan' WHERE id = hp;
  IF (SELECT health_changed_at FROM mymeal.health_profiles WHERE id = hp) <= at0 THEN RAISE EXCEPTION 'FAIL a diet change was hidden by a name'; END IF; n := n + 1;
  SELECT health_changed_at INTO at0 FROM mymeal.health_profiles WHERE id = hp;
  UPDATE mymeal.health_profiles SET weight_kg = 61 WHERE id = hp;
  IF (SELECT health_changed_at FROM mymeal.health_profiles WHERE id = hp) <= at0 THEN RAISE EXCEPTION 'FAIL a new weight was not noticed'; END IF; n := n + 1;
  SELECT health_changed_at INTO at0 FROM mymeal.health_profiles WHERE id = hp;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (hp, 'peanut', 'severe');
  IF (SELECT health_changed_at FROM mymeal.health_profiles WHERE id = hp) <= at0 THEN RAISE EXCEPTION 'FAIL a new allergy was not noticed'; END IF; n := n + 1;

  -- ===== the area comes from the saved address =====
  INSERT INTO mymeal.service_areas (name) VALUES ('Zed Nagar'), ('Zed Nagar East'), ('Quux');
  t := pg_temp.run(o, format('insert into mymeal.household_addresses (household_id, address_line) values (%L, ''Flat 4, zed-nagar east, Pune'') returning ''done''', h));
  IF t <> 'done' OR (SELECT area FROM mymeal.households WHERE id = h) <> 'Zed Nagar East' THEN RAISE EXCEPTION 'FAIL no area from the address (%)', t; END IF; n := n + 1;
  t := pg_temp.run(o, format('update mymeal.household_addresses set address_line = ''9 Quux Road'' where household_id = %L returning ''done''', h));
  IF (SELECT area FROM mymeal.households WHERE id = h) <> 'Quux' THEN RAISE EXCEPTION 'FAIL the area did not move with the home (%)', t; END IF; n := n + 1;
  UPDATE mymeal.household_addresses SET address_line = '9 Quuxton Road' WHERE household_id = h;
  IF (SELECT area FROM mymeal.households WHERE id = h) <> 'Quux' OR mymeal.area_in('9 Quuxton Road') IS NOT NULL THEN RAISE EXCEPTION 'FAIL part of a word was taken for an area'; END IF; n := n + 1;
  UPDATE mymeal.households SET area = 'Typed by staff' WHERE id = h;
  UPDATE mymeal.household_addresses SET address_line = 'Zed Nagar 1' WHERE household_id = h;
  IF (SELECT area FROM mymeal.households WHERE id = h) <> 'Typed by staff' THEN RAISE EXCEPTION 'FAIL the area staff typed was replaced'; END IF; n := n + 1;

  -- ===== a home nobody named takes its holder's name =====
  UPDATE mymeal.households SET name = 'My home' WHERE id = h;
  UPDATE mymeal.health_profiles SET name = 'Me' WHERE household_id = h AND is_account_holder;
  IF (SELECT name FROM mymeal.households WHERE id = h) <> 'My home' THEN RAISE EXCEPTION 'FAIL a home was named after "Me"'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET name = 'Meera Joshi' WHERE household_id = h AND is_account_holder;
  IF (SELECT name FROM mymeal.households WHERE id = h) <> 'Meera Joshi''s home' THEN RAISE EXCEPTION 'FAIL the home kept the name every home has'; END IF; n := n + 1;
  UPDATE mymeal.health_profiles SET name = 'Meera Rao' WHERE household_id = h AND is_account_holder;
  IF (SELECT name FROM mymeal.households WHERE id = h) <> 'Meera Rao''s home' THEN RAISE EXCEPTION 'FAIL the home did not follow the new name'; END IF; n := n + 1;
  UPDATE mymeal.households SET name = 'Joshi home' WHERE id = h;
  UPDATE mymeal.health_profiles SET name = 'Someone Else' WHERE household_id = h AND is_account_holder;
  IF (SELECT name FROM mymeal.households WHERE id = h) <> 'Joshi home' THEN RAISE EXCEPTION 'FAIL a name staff typed was replaced'; END IF; n := n + 1;

  -- ===== the home's own page and the list say it is on its trial =====
  INSERT INTO mymeal.subscriptions (household_id, status, is_trial, trial_ends_on) VALUES (h, 'active', true, mymeal.india_today() + 5);
  IF pg_temp.run(boss, format('select mymeal.admin_home(%L) ->> ''plan''', h)) <> 'trial' THEN RAISE EXCEPTION 'FAIL the home page does not say trial'; END IF; n := n + 1;
  IF pg_temp.run(boss, format('select x ->> ''plan'' from jsonb_array_elements(to_jsonb(mymeal.admin_customers())) x where x ->> ''householdId'' = %L', h)) <> 'trial' THEN RAISE EXCEPTION 'FAIL the list does not say trial (%)', pg_temp.run(boss, 'select left(mymeal.admin_customers()::text, 300)'); END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

-- AC-GRO: "Send list to cook" names the ready items to the cook. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE d date := mymeal.india_today(); msg text;
  boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); cu uuid := gen_random_uuid(); h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); l uuid; a uuid; ing record; item jsonb;
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ck, cu]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id = ck;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck, 'MOCK area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'MOCK home');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d, d + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.assignments (household_id, cook_id, status) VALUES (h, ck, 'accepted');
  SELECT id, name INTO ing FROM mymeal.ingredients ORDER BY name LIMIT 1;
  INSERT INTO mymeal.grocery_lists (household_id, plan_id) VALUES (h, pl) RETURNING id INTO l;
  INSERT INTO mymeal.grocery_items (list_id, household_id, ingredient_id, grams, state) VALUES (l, h, ing.id, 100, 'ready');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.send_list_to_cook(h);
  RESET ROLE;
  SELECT message INTO msg FROM mymeal.notifications WHERE user_id = ck ORDER BY created_at DESC LIMIT 1;
  IF msg NOT LIKE 'Your customer has 1 grocery items ready: ' || ing.name || '. Sent %' THEN RAISE EXCEPTION 'FAILED: %', msg; END IF;
  -- the cook's stock list: a first purchase, then what was marked after it arrived
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ck, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  item := mymeal.cook_ready_items()->0->'items'->0;
  RESET ROLE;
  IF item->>'id' <> ing.id OR (item->>'refill')::boolean OR item->>'level' IS NOT NULL THEN RAISE EXCEPTION 'FAILED new item: %', item; END IF;
  INSERT INTO mymeal.stock_levels (household_id, ingredient_id, level, checked_at) VALUES (h, ing.id, 'finished', now() - interval '1 day'), (h, ing.id, 'low', now());
  SET LOCAL ROLE authenticated;
  item := mymeal.cook_ready_items()->0->'items'->0;
  RESET ROLE;
  IF NOT (item->>'refill')::boolean OR item->>'level' <> 'low' THEN RAISE EXCEPTION 'FAILED refill: %', item; END IF;
  RAISE EXCEPTION 'PASSED 3 assertions';
END $t$;

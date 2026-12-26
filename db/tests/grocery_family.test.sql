-- Spec 011 part 2: AC-GRO-01 to 05, AC-UNA-02 to 08, AC-PAN-01 to 03, AC-FAM-01 to 08 against the database. Needs migrations 0001..0031.
-- One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;  c int;  t text;  r text;  tok text;  tok2 text;  sw uuid;  msg uuid;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();  ck1 uuid := gen_random_uuid();  ops uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();     pl2 uuid := gen_random_uuid();   pl_other uuid := gen_random_uuid();
  rc uuid := gen_random_uuid();
  mlunch uuid := gen_random_uuid(); mdinner uuid := gen_random_uuid(); mstarted uuid := gen_random_uuid(); mother uuid := gen_random_uuid();
  i_paneer uuid;  i_tomato uuid;  i_onion uuid;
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
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.as_svc(p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SET LOCAL ROLE service_role;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN res := SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.val_svc(p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SET LOCAL ROLE service_role;
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, ck1, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(ck1,'cook',NULL,'Sunita Rao'),(ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, documents, background_recorded) VALUES (ck1,'Baner','approved','[]',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true),(p2,h2,'Meera','self',true);
  INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (h1, ck1, 'active', today, '{lunch}', '12:00', '13:00');
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'Paneer bhurji', 'e1', 'p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pl, h1, today - 1, today + 5, 'in_progress', false, 'e1', 'p1'),
    (pl2, h1, today + 20, today + 26, 'draft', false, 'e1', 'p1'),
    (pl_other, h2, today - 1, today + 5, 'in_progress', false, 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (mlunch, pl, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mdinner, pl, rc, today, 'dinner', 1, 'e1', 'p1', clock_timestamp()),
    (mstarted, pl, rc, today + 1, 'lunch', 1, 'e1', 'p1', clock_timestamp()),
    (mother, pl_other, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  UPDATE mymeal.meals SET status = 'preparing' WHERE id = mstarted;

  -- ===== AC-GRO-01, 05 the list is built from a confirmed plan only =====
  t := pg_temp.as_user(cust2, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)', h1, pl, '[]'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 another household saved this list (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)', h1, pl2, '[]'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-GRO-05 a list was made for an unconfirmed plan (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)', h1, pl, '[{"ingredient_id":"unicorn","grams":100}]'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 an unknown ingredient was accepted (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"onion","grams":1200},{"ingredient_id":"paneer","grams":900},{"ingredient_id":"tomato","grams":1000}]'));
  r := pg_temp.val_as(cust1, format('select count(*)::text from mymeal.my_grocery(%L)', h1));
  IF r <> '3' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 the owner does not see 3 items (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust2, format('select count(*)::text from mymeal.my_grocery(%L)', h1));
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 another household saw this list (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, 'select count(*) from mymeal.grocery_items');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 a customer read the item table directly (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.grocery_items (list_id, household_id, ingredient_id) select id, household_id, %L from mymeal.grocery_lists', 'ghee'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GRO-01 a customer wrote an item directly (%)', t; END IF;  n := n + 1;

  SELECT id INTO i_onion FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'onion';
  SELECT id INTO i_paneer FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'paneer';
  SELECT id INTO i_tomato FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'tomato';

  -- ===== AC-GRO-03 item states =====
  r := pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_onion, 'mark_ready'));
  IF r <> 'ready' THEN RAISE EXCEPTION 'FAIL AC-GRO-03 mark ready (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.set_item_state(%L, %L)', i_onion, 'keep'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-GRO-03 a move that is not allowed was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.set_item_state(%L, %L)', i_paneer, 'mark_unavailable'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GRO-03 another household changed an item (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_paneer, 'mark_unavailable'));
  IF r <> 'unavailable' THEN RAISE EXCEPTION 'FAIL AC-GRO-03 mark unavailable (%)', r; END IF;  n := n + 1;

  -- ===== AC-UNA-01 to 04 the swap: the server proposes, the customer chooses =====
  t := pg_temp.as_user(cust1, format('select mymeal.propose_grocery_swap(%L, %L, 700, %L)', i_paneer, 'tofu', 'Allergen check passed, protein 33 g per serving'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-UNA-04 a customer proposed their own swap (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select mymeal.propose_grocery_swap(%L, %L, 700, %L)', i_onion, 'tofu', 'x'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-UNA-01 a swap was proposed for an item that is not unavailable (%)', t; END IF;  n := n + 1;
  sw := pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 700, %L)::text', i_paneer, 'tofu', 'Allergen check passed, protein 33 g per serving'))::uuid;
  r := pg_temp.val_as(cust1, format('select swap_name || swap_grams::text from mymeal.my_grocery(%L) where item_id = %L', h1, i_paneer));
  IF r <> 'Tofu700' THEN RAISE EXCEPTION 'FAIL AC-UNA-01 the offer is not shown with the item (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.apply_grocery_swap(%L)', sw));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-UNA-03 another household used this swap (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.apply_grocery_swap(%L)::text', sw));
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE id = i_paneer AND state = 'swapped';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-03 the item was not swapped'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'tofu' AND state = 'to_buy' AND grams = 700;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-03 the replacement is not on the list'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.apply_grocery_swap(%L)', sw));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-UNA-03 a swap was used twice (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_household_id = h1 AND action = 'grocery_swap_used';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-03 the swap was not audited (%)', c; END IF;  n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = ck1 AND message LIKE '%will use tofu in place of paneer this week.') THEN RAISE EXCEPTION 'FAIL AC-UNA-03 the cook was not told of the swap'; END IF;  n := n + 1;
  -- Keep goes back to "still needed" and cancels the offer
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_tomato, 'mark_unavailable'));
  PERFORM pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 800, %L)::text', i_tomato, 'cucumber', 'Allergen check passed, protein 1 g per serving'));
  r := pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_tomato, 'keep'));
  SELECT count(*) INTO c FROM mymeal.grocery_swaps WHERE item_id = i_tomato AND status = 'proposed';
  IF r <> 'to_buy' OR c <> 0 THEN RAISE EXCEPTION 'FAIL AC-UNA-03 Keep did not cancel the offer (% %)', r, c; END IF;  n := n + 1;

  -- ===== AC-GRO-03 a changed plan updates what is still to buy and never takes back a tick =====
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"onion","grams":5000},{"ingredient_id":"tomato","grams":1100}]'));
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE household_id = h1 AND ((ingredient_id = 'onion' AND state = 'ready' AND grams = 1200) OR (ingredient_id = 'tomato' AND state = 'to_buy' AND grams = 1100));
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-GRO-03 a re-save changed a ready item or missed a to-buy one (%)', c; END IF;  n := n + 1;

  -- 0127: what no dish needs any more leaves the list; a used swap stays, on top of what the week itself needs of it
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"onion","grams":5000},{"ingredient_id":"tomato","grams":1100},{"ingredient_id":"ghee","grams":50}]'));
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"onion","grams":5000},{"ingredient_id":"tomato","grams":1100},{"ingredient_id":"tofu","grams":100}]'));
  IF EXISTS (SELECT 1 FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'ghee') THEN RAISE EXCEPTION 'FAIL AC-GRO-03 an item no dish needs stayed'; END IF;  n := n + 1;
  SELECT grams INTO c FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'tofu';
  IF c IS DISTINCT FROM 800 THEN RAISE EXCEPTION 'FAIL AC-UNA-03 the swapped amount was lost (%)', c; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"onion","grams":5000},{"ingredient_id":"tomato","grams":1100}]'));
  IF NOT EXISTS (SELECT 1 FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'tofu') THEN RAISE EXCEPTION 'FAIL AC-UNA-03 a used swap left the list'; END IF;  n := n + 1;

  -- ===== AC-GRO-04 send the list to the cook =====
  r := pg_temp.val_as(cust1, format('select mymeal.send_list_to_cook(%L)::text', h1));
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = ck1 AND message LIKE '%1 grocery items ready%';
  IF r <> '1' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-GRO-04 the cook was not told (% %)', r, c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.send_list_to_cook(%L)', h1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-GRO-04 another household sent this list (%)', t; END IF;  n := n + 1;

  -- ===== AC-PAN-01 to 03 the Pantry =====
  t := pg_temp.as_user(cust1, format('select mymeal.record_stock_check(%L, %L, %L::jsonb)', h1, ck1, '[]'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-PAN-03 a customer wrote a stock check (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_stock_check(%L, %L, %L::jsonb)::text', h1, ck1, '[{"ingredient_id":"sunflower_oil","level":"low","left":"150 ml"},{"ingredient_id":"paneer","level":"finished"},{"ingredient_id":"onion","level":"full","left":"2 kg"}]'));
  r := pg_temp.val_as(cust1, format('select count(*)::text from mymeal.my_pantry(%L)', h1));
  IF r <> '3' THEN RAISE EXCEPTION 'FAIL AC-PAN-01 the owner does not see 3 stock lines (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select checked_by_name from mymeal.my_pantry(%L) limit 1', h1));
  IF r <> 'Sunita' THEN RAISE EXCEPTION 'FAIL AC-PAN-01 the cook is not named by first name (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust2, format('select count(*)::text from mymeal.my_pantry(%L)', h1));
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-PAN-01 another household saw this Pantry (%)', r; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_stock_check(%L, %L, %L::jsonb)::text', h1, ck1, '[{"ingredient_id":"sunflower_oil","level":"half"}]'));
  r := pg_temp.val_as(cust1, format('select level from mymeal.my_pantry(%L) where ingredient_id = %L', h1, 'sunflower_oil'));
  IF r <> 'half' THEN RAISE EXCEPTION 'FAIL AC-PAN-02 the newest check does not win (%)', r; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_stock_check(%L, %L, %L::jsonb)::text', h1, ck1, '[{"ingredient_id":"sunflower_oil","level":"low"}]'));
  r := pg_temp.val_as(cust1, format('select mymeal.add_pantry_to_list(%L)::text', h1));
  IF r <> '1' THEN RAISE EXCEPTION 'FAIL AC-PAN-03 add did not add the Low item once (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.add_pantry_to_list(%L)::text', h1));
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-PAN-03 adding twice added twice (%)', r; END IF;  n := n + 1;

  -- ===== AC-FAM-01, 02 the family link: only a hash is kept, and the answer is the same for every failure =====
  t := pg_temp.as_user(cust1, format('select mymeal.make_family_link(%L)', h1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-FAM-01 a customer made a family link (%)', t; END IF;  n := n + 1;
  tok := pg_temp.val_as(ops, format('select mymeal.make_family_link(%L)', h1));
  IF length(tok) < 64 THEN RAISE EXCEPTION 'FAIL AC-FAM-01 the token is too short (%)', length(tok); END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.family_links WHERE household_id = h1 AND token_hash = sha256(convert_to(tok, 'utf8')) AND encode(token_hash, 'hex') <> tok;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-FAM-01 the token is not stored as a hash'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select * from mymeal.family_meals(%L)', tok));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-FAM-02 a signed-in customer called a family function (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', 'not-a-token'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-02 a wrong token was accepted (%)', t; END IF;  n := n + 1;

  -- ===== AC-FAM-03 only what a family may see =====
  r := pg_temp.val_svc(format('select count(*)::text from mymeal.family_meals(%L)', tok));
  IF r <> '3' THEN RAISE EXCEPTION 'FAIL AC-FAM-03 the family does not see its 3 meals, or sees another home (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_svc(format('select cook_first from mymeal.family_meals(%L) limit 1', tok));
  IF r <> 'Sunita' THEN RAISE EXCEPTION 'FAIL AC-FAM-03 the cook is not shown by first name (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM pg_proc WHERE proname = 'family_meals' AND pronamespace = 'mymeal'::regnamespace AND pg_get_function_result(oid) ~* '(allerg|weight|medical|condition|kcal|calor|health)';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-FAM-03 the family view can return a health or nutrition field'; END IF;  n := n + 1;

  -- ===== AC-FAM-04 choose a menu =====
  t := pg_temp.as_svc(format('select mymeal.send_menu_options(%L, ARRAY[%L, %L])', mdinner, 'Dal palak and jeera rice', 'Chana masala and roti'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 the server could not send options (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.send_menu_options(%L, ARRAY[%L, %L])', mdinner, 'a', 'b'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a customer sent menu options (%)', t; END IF;  n := n + 1;
  -- choices close at 6 pm the day before, and each option carries a checked recipe (spec 023)
  UPDATE mymeal.meals SET slot_date = today + 2 WHERE id = mdinner;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1, p1, 'given', 'v0', cust1);
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (mdinner, p1, 1) ON CONFLICT DO NOTHING;
  UPDATE mymeal.menu_options SET picks = (SELECT jsonb_agg(jsonb_build_object('name', o, 'recipeId', rc, 'portions', jsonb_build_object(p1::text, 1), 'checkedAt', clock_timestamp()))
    FROM unnest(options) o) WHERE meal_id = mdinner;
  t := pg_temp.as_svc(format('select mymeal.family_choose(%L, %L, %L)', tok, mdinner, 'Pizza'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a dish that was not offered was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select mymeal.family_choose(%L, %L, %L)', tok, mdinner, 'Dal palak and jeera rice'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a valid choice failed (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.family_choose(%L, %L, %L)::text', tok, mdinner, 'Chana masala and roti'));
  SELECT count(*) INTO c FROM mymeal.family_choices WHERE meal_id = mdinner AND option = 'Chana masala and roti';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a second choice did not replace the first (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select mymeal.family_choose(%L, %L, %L)', tok, mother, 'Dal palak and jeera rice'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a family chose for another home (%)', t; END IF;  n := n + 1;
  INSERT INTO mymeal.menu_options (meal_id, options) VALUES (mstarted, ARRAY['A dish', 'B dish']);
  t := pg_temp.as_svc(format('select mymeal.family_choose(%L, %L, %L)', tok, mstarted, 'A dish'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-FAM-04 a choice was taken after the cook started (%)', t; END IF;  n := n + 1;

  -- ===== AC-FAM-06 report a problem goes to the complaints queue =====
  t := pg_temp.as_svc(format('select mymeal.family_report(%L, %L, %L, %L)', tok, 'refund', 'Lunch today', 'Lunch came 40 minutes late today'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-FAM-06 an unknown category was accepted (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'late', 'Lunch today', 'Lunch came 40 minutes late today'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND source = 'family_link' AND type = 'late_or_missed' AND priority = 'normal' AND NOT in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-FAM-06 the report is not in the complaints queue (%)', c; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'other', NULL, 'My son had a rash after dinner'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND source = 'family_link' AND type = 'allergy_safety' AND priority = 'safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-FAM-06 a reaction was not put in the safety log (%)', c; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'quality', NULL, 'The dal was cold when it arrived'));
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'missing', NULL, 'The raita was missing from lunch'));
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'other', NULL, 'Please call about tomorrow plans'));
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok, 'other', NULL, 'Another ordinary report to fill the cap'));
  t := pg_temp.as_svc(format('select mymeal.family_report(%L, %L, %L, %L)', tok, 'other', NULL, 'One report too many for this home'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-FAM-06 more than five open reports were accepted (%)', t; END IF;  n := n + 1;

  -- ===== AC-FAM-07, 08 abilities, off, expiry, and a new link replacing the old =====
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, true, true, false, true, true, true)::text', h1));
  t := pg_temp.as_svc(format('select mymeal.family_choose(%L, %L, %L)', tok, mdinner, 'Dal palak and jeera rice'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-07 a switched-off ability still worked (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_svc(format('select count(*) filter (where options is not null)::text from mymeal.family_meals(%L)', tok));
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-FAM-07 a switched-off ability is still on the page (%)', r; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, false, true, true, true, true, true)::text', h1));
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-02 a turned-off link still worked (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, true, true, true, true, true, true)::text', h1));
  UPDATE mymeal.family_links SET expires_at = now() - interval '1 minute' WHERE household_id = h1;
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-08 an expired link still worked (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, true, true, true, true, true, true, true)::text', h1));
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-FAM-08 a renewed link did not work (%)', t; END IF;  n := n + 1;
  tok2 := pg_temp.val_as(ops, format('select mymeal.make_family_link(%L)', h1));
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-FAM-01 the old link still worked after a new one was made (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_household_id = h1 AND action IN ('family_link_made', 'family_link_changed');
  IF c < 6 THEN RAISE EXCEPTION 'FAIL AC-FAM-01 link changes were not audited (%)', c; END IF;  n := n + 1;

  -- ===== AC-UNA-06 to 08 Unavailable items, the message and the reply =====
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_tomato, 'mark_unavailable'));
  sw := pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 800, %L)::text', i_tomato, 'cucumber', 'Allergen check passed, protein 1 g per serving'))::uuid;
  t := pg_temp.as_user(cust1, 'select * from mymeal.unavailable_items()');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-UNA-06 a customer opened the admin list (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(ops, format('select count(*)::text from mymeal.unavailable_items() where household_id = %L', h1));
  IF r <> '1' THEN RAISE EXCEPTION 'FAIL AC-UNA-06 the admin does not see the unavailable item (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.queue_whatsapp(%L, %L)', sw, 'Tomato is unavailable. Swap for cucumber? Reply YES or NO.'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-UNA-08 a customer queued a message (%)', t; END IF;  n := n + 1;
  msg := pg_temp.val_as(ops, format('select mymeal.queue_whatsapp(%L, %L)::text', sw, 'Tomato is unavailable. Swap for cucumber? Reply YES or NO.'))::uuid;
  SELECT count(*) INTO c FROM mymeal.whatsapp_messages WHERE id = msg AND status = 'not_connected';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-08 the message is not kept as not connected'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cust1 AND message LIKE 'Tomato is unavailable%';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-07 the owner did not get the in-app notice (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.record_whatsapp_answer(%L, %L)', msg, 'yes'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-UNA-07 a customer recorded a WhatsApp answer (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_whatsapp_answer(%L, %L)::text', msg, 'maybe'));
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE id = i_tomato AND state = 'unavailable';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-07 an answer that is not YES or NO changed something'; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_whatsapp_answer(%L, %L)::text', msg, 'yes'));
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE id = i_tomato AND state = 'swapped';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-07 YES did not apply the swap'; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.record_whatsapp_answer(%L, %L)::text', msg, 'no'));
  SELECT count(*) INTO c FROM mymeal.whatsapp_messages WHERE id = msg AND answer = 'yes';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-UNA-07 a second reply changed the answer'; END IF;  n := n + 1;


  -- ===== 0031 review fixes =====
  t := pg_temp.as_svc(format('select mymeal.send_menu_options(%L, ARRAY[%L, %L])', mstarted, 'A dish', 'B dish'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 options were sent for a meal the cook started (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select mymeal.send_menu_options(%L, ARRAY[%L, %L])', mlunch, 'Same', 'Same'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL 0031 duplicate options were accepted (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_svc(format('select mymeal.looks_like_reaction(%L)::text', 'he had ulti and loose motion'));
  IF r <> 'true' THEN RAISE EXCEPTION 'FAIL 0031 the wider word list missed ulti (%)', r; END IF;  n := n + 1;

  -- safety reports are never refused by the cap (5 are open now)
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND status = 'open' AND type <> 'allergy_safety';
  IF c <> 5 THEN RAISE EXCEPTION 'FAIL 0031 setup: expected 5 open non-safety reports (%)', c; END IF;  n := n + 1;
  PERFORM pg_temp.val_svc(format('select mymeal.family_report(%L, %L, %L, %L)::text', tok2, 'other', NULL, 'He vomited after lunch today'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND source = 'family_link' AND type = 'allergy_safety' AND in_safety_log;
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL 0031 a reaction report was refused or not logged (%)', c; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'other', NULL, 'She came out in hives after dinner'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND source = 'customer' AND type = 'allergy_safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL 0031 the customer safety report was refused or not logged (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)', h1, 'quality', NULL, 'The roti was hard today again'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 the cap stopped applying to ordinary complaints (%)', t; END IF;  n := n + 1;

  -- an item has one live proposal; a swap to the same ingredient is refused; the safety picture is checked again on apply
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_onion, 'mark_unavailable'));
  t := pg_temp.as_svc(format('select mymeal.propose_grocery_swap(%L, %L, 500, %L)', i_onion, 'onion', 'same'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 a swap to the same ingredient was proposed (%)', t; END IF;  n := n + 1;
  sw := pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 500, %L)::text', i_onion, 'cucumber', 'Allergen check passed, protein 1 g per serving'))::uuid;
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1, 'peanut', 'severe');
  t := pg_temp.as_user(cust1, format('select mymeal.apply_grocery_swap(%L)', sw));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 a swap applied after an allergy was added (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE id = i_onion AND state = 'unavailable';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL 0031 the refused swap changed the item'; END IF;  n := n + 1;
  DELETE FROM mymeal.allergies WHERE profile_id = p1 AND allergen = 'peanut';

  -- a swap cannot land on an unavailable item
  PERFORM pg_temp.val_as(cust1, format('select mymeal.save_grocery_list(%L, %L, %L::jsonb)::text', h1, pl, '[{"ingredient_id":"ghee","grams":300}]'));
  SELECT id INTO i_paneer FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'ghee';
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_item_state(%L, %L)', i_paneer, 'mark_unavailable'));
  sw := pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 100, %L)::text', i_onion, 'ghee', 'Allergen check passed, protein 0 g per serving'))::uuid;
  t := pg_temp.as_user(cust1, format('select mymeal.apply_grocery_swap(%L)', sw));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 a swap landed on an unavailable item (%)', t; END IF;  n := n + 1;

  -- one live WhatsApp message per swap, and a late YES is kept without applying anything
  sw := pg_temp.val_svc(format('select mymeal.propose_grocery_swap(%L, %L, 500, %L)::text', i_onion, 'cucumber', 'Allergen check passed, protein 1 g per serving'))::uuid;
  msg := pg_temp.val_as(ops, format('select mymeal.queue_whatsapp(%L, %L)::text', sw, 'Onion is unavailable. Swap for cucumber? Reply YES or NO.'))::uuid;
  t := pg_temp.as_user(ops, format('select mymeal.queue_whatsapp(%L, %L)', sw, 'Onion is unavailable. Swap for cucumber? Reply YES or NO.'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 a second live message was queued for one swap (%)', t; END IF;  n := n + 1;
  UPDATE mymeal.grocery_swaps SET status = 'expired' WHERE id = sw;
  t := pg_temp.as_svc(format('select mymeal.record_whatsapp_answer(%L, %L)', msg, 'yes'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL 0031 a late YES raised an error (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.whatsapp_messages WHERE id = msg AND answer = 'yes' AND status = 'answered';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL 0031 a late YES was not recorded'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE id = i_onion AND state = 'unavailable';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL 0031 a late YES changed the list'; END IF;  n := n + 1;

  -- the list-to-cook throttle, and an empty list does not notify the cook
  t := pg_temp.as_user(cust1, format('select mymeal.send_list_to_cook(%L)', h1));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL 0031 the list was sent twice within minutes (%)', t; END IF;  n := n + 1;

  -- a stock check from a cook who is not assigned
  t := pg_temp.as_svc(format('select mymeal.record_stock_check(%L, %L, %L::jsonb)', h1, cust2, '[{"ingredient_id":"onion","level":"full"}]'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL 0031 a stock check from an unassigned cook was accepted (%)', t; END IF;  n := n + 1;

  -- a link stops when the owner is switched off; a new token does not switch a link back on
  UPDATE mymeal.users SET active = false WHERE id = cust1;
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok2));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL 0031 a link worked for a switched-off owner (%)', t; END IF;  n := n + 1;
  UPDATE mymeal.users SET active = true WHERE id = cust1;
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok2));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL 0031 the link did not come back with the owner (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, false, true, true, true, true, true)::text', h1));
  tok := pg_temp.val_as(ops, format('select mymeal.make_family_link(%L)', h1));
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL 0031 a new token switched a link back on (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(ops, format('select mymeal.set_family_link(%L, true, true, true, true, true, true)::text', h1));
  t := pg_temp.as_svc(format('select * from mymeal.family_meals(%L)', tok));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL 0031 turning the link on did not work (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_household_id = h1 AND action = 'family_link_changed' AND reason LIKE 'on=%';
  IF c < 1 THEN RAISE EXCEPTION 'FAIL 0031 link changes carry no detail (%)', c; END IF;  n := n + 1;

  -- 0032: one low or out item can be added from the Pantry board; a full one, an unknown one and another home are refused
  t := pg_temp.as_user(cust1, format('select mymeal.add_pantry_item_to_list(%L, %L)', h1, 'onion'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL 0032 a full jar was added (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.add_pantry_item_to_list(%L, %L)', h1, 'no_such_item'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL 0032 an item with no stock check was added (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.add_pantry_item_to_list(%L, %L)', h1, 'sunflower_oil'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL 0032 another home added to this list (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.add_pantry_item_to_list(%L, %L)', h1, 'sunflower_oil'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL 0032 a low item could not be added (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.add_pantry_item_to_list(%L, %L)::text', h1, 'sunflower_oil'));
  SELECT count(*) INTO c FROM mymeal.grocery_items WHERE household_id = h1 AND ingredient_id = 'sunflower_oil' AND from_pantry;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL 0032 adding twice did not add once (%)', c; END IF;  n := n + 1;

  -- 0033: the family page's name and switches, same link rules, service role only
  t := pg_temp.as_user(cust1, format('select * from mymeal.family_info(%L)', tok));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL 0033 a customer called family_info (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_svc(format('select * from mymeal.family_info(%L)', 'wrong-token'));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL 0033 a wrong token worked (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_svc(format('select family_name || can_choose::text from mymeal.family_info(%L)', tok));
  IF r <> 'Kulkarnitrue' THEN RAISE EXCEPTION 'FAIL 0033 wrong name or switches (%)', r; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

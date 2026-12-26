-- AC-ADX-02, 06, AC-ADM-11: staff see the cook's own stars and the free trial. Needs migrations 0001..0128. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; j jsonb; me jsonb; plan uuid; i int; m uuid;
  d date := (now() at time zone 'Asia/Kolkata')::date;
  ops uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); quiet uuid := gen_random_uuid(); home uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, cust, cook, quiet]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'operations' WHERE id = ops;
  UPDATE mymeal.users SET role = 'cook', full_name = 'TEST cook' WHERE id IN (cook, quiet);
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'TEST area', 'approved'), (quiet, 'TEST area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (home, cust, 'TEST home', 'TEST area');
  INSERT INTO mymeal.subscriptions (household_id, status, is_trial, trial_ends_on) VALUES (home, 'active', true, d + 3);
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (home, d - 6, d, 'confirmed', 't', 't') RETURNING id INTO plan;
  DELETE FROM mymeal.meal_ratings WHERE true;   -- rolled back with the rest
  -- the cook got 5 and 4 stars, one family gave none; the other cook's only rating has none. Taste is low everywhere
  FOR i IN 1..4 LOOP
    INSERT INTO mymeal.meals (plan_id, slot_date, slot, status, engine_version, prompt_version) VALUES (plan, d - i, 'lunch', 'served', 't', 't') RETURNING id INTO m;
    INSERT INTO mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, cook_stars)
      VALUES (m, home, CASE WHEN i = 4 THEN quiet ELSE cook END, 2, 'just_right', CASE i WHEN 1 THEN 5 WHEN 2 THEN 4 END);
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);

  j := mymeal.admin_overview();
  IF (j->>'rating')::numeric <> 4.5 OR (j->>'ratings')::int <> 2 THEN RAISE EXCEPTION 'FAIL overview %', j; END IF; n := n + 1;
  j := mymeal.admin_cook_performance();
  SELECT x INTO me FROM jsonb_array_elements(j) x WHERE x->>'cookId' = cook::text;
  IF (me->>'tasteSum')::int <> 9 OR (me->>'ratings')::int <> 2 THEN RAISE EXCEPTION 'FAIL performance %', me; END IF; n := n + 1;
  SELECT x INTO me FROM jsonb_array_elements(j) x WHERE x->>'cookId' = quiet::text;
  IF (me->>'tasteSum')::int <> 0 OR (me->>'ratings')::int <> 0 THEN RAISE EXCEPTION 'FAIL a cook without stars %', me; END IF; n := n + 1;
  j := mymeal.admin_analytics(30);
  IF (j->>'tasteSum')::int <> 9 OR (j->>'ratings')::int <> 2 THEN RAISE EXCEPTION 'FAIL analytics %', j; END IF; n := n + 1;
  SELECT x INTO me FROM jsonb_array_elements(j->'areas') x WHERE x->>'area' = 'TEST area';
  IF (me->>'tasteSum')::int <> 9 OR (me->>'ratings')::int <> 2 THEN RAISE EXCEPTION 'FAIL analytics by area %', me; END IF; n := n + 1;

  SELECT x INTO me FROM jsonb_array_elements(mymeal.admin_homes()) x WHERE x->>'id' = home::text;
  IF me->>'planKind' IS DISTINCT FROM 'trial' THEN RAISE EXCEPTION 'FAIL trial %', me; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'paused' WHERE household_id = home;
  SELECT x INTO me FROM jsonb_array_elements(mymeal.admin_homes()) x WHERE x->>'id' = home::text;
  IF me->>'planKind' IS DISTINCT FROM 'trial' THEN RAISE EXCEPTION 'FAIL paused trial %', me; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'expired' WHERE household_id = home;
  -- ending a trial frees the cook, and the home leaves the list; a booking still open keeps it there
  INSERT INTO mymeal.assignments (household_id, plan_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (home, plan, cook, 'active', d - 6, '{lunch}', '12:00', '13:00');
  SELECT x INTO me FROM jsonb_array_elements(mymeal.admin_homes()) x WHERE x->>'id' = home::text;
  IF me IS NULL OR me->>'planKind' IS NOT NULL THEN RAISE EXCEPTION 'FAIL ended trial %', me; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'active', is_trial = false, plan_kind = 'weekly', trial_ends_on = null WHERE household_id = home;
  SELECT x INTO me FROM jsonb_array_elements(mymeal.admin_homes()) x WHERE x->>'id' = home::text;
  IF me->>'planKind' IS DISTINCT FROM 'weekly' THEN RAISE EXCEPTION 'FAIL paid plan %', me; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

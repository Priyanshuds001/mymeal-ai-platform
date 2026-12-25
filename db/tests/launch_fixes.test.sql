-- 0105: opening a plan stays fast (AC-PLN-44), a home with no possible plan is shown to staff (AC-ADM-39), one cook is never booked twice
-- by accident (AC-ADM-14), and a trial that is over cannot confirm a week (AC-SUB-19). Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; today date := mymeal.india_today();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); ai uuid := gen_random_uuid(); di uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid(); h2 uuid := gen_random_uuid(); h3 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); s uuid; me uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); a3 uuid := gen_random_uuid(); a4 uuid := gen_random_uuid(); a5 uuid := gen_random_uuid(); a6 uuid := gen_random_uuid(); a7 uuid := gen_random_uuid(); a8 uuid := gen_random_uuid();
  why text; hx uuid; cx uuid; kx uuid; sx uuid; ax uuid; px uuid;
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[c1,c2,c3,ck,ck2,ops,sup,ai,di]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (c1,'customer',NULL,'C1'),(c2,'customer',NULL,'C2'),(c3,'customer',NULL,'C3'),
    (ck,'cook',NULL,'Cook'),(ck2,'cook',NULL,'Cook2'),(ops,'admin','operations','Ops'),(sup,'admin','support','Sup'),(ai,'admin','ai_quality','AI'),(di,'dietitian',NULL,'Di')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck,'Baner','approved'),(ck2,'Baner','approved')
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1,c1,'MOCK 1'),(h2,c2,'MOCK 2'),(h3,c3,'MOCK 3');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (me,h1,'A','self',true),(gen_random_uuid(),h2,'B','self',true),(gen_random_uuid(),h3,'C','self',true);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h1,me,'given','1',c1);
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (r1,'Mine','e','p'),(r2,'Theirs','e','p'),(r3,'Unused','e','p');
  INSERT INTO mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) SELECT x, (SELECT id FROM mymeal.ingredients ORDER BY id LIMIT 1), 10 FROM unnest(ARRAY[r1,r2,r3]) x;
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES
    (p1,h1,today+2,today+8,'validated','e','p'),(p2,h2,today+2,today+8,'validated','e','p');
  INSERT INTO mymeal.meals (plan_id, slot_date, slot, recipe_id, engine_version, prompt_version, checked_at) VALUES (p1,today+2,'lunch',r1,'e','p',clock_timestamp()),(p2,today+2,'lunch',r2,'e','p',clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT id, me, 1 FROM mymeal.meals WHERE plan_id = p1;

  -- ===== AC-PLN-44: the same people see the same dishes, and the staff check runs once for the whole read =====
  t := pg_temp.run(c1, format('select string_agg(name, '','' order by name) from mymeal.recipes where id in (%L,%L,%L)', r1,r2,r3));
  IF t <> 'Mine' THEN RAISE EXCEPTION 'FAIL AC-RLS-01 customer dishes %', t; END IF; n := n + 1;
  t := pg_temp.run(c1, format('select count(*)::text from mymeal.recipe_ingredients where recipe_id in (%L,%L,%L)', r1,r2,r3));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL AC-RLS-01 customer amounts %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select count(*)::text from mymeal.recipes where id in (%L,%L,%L)', r1,r2,r3));
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-RLS-02 a cook with no home saw %', t; END IF; n := n + 1;
  t := pg_temp.run(c3, format('select count(*)::text from mymeal.recipes where id in (%L,%L,%L)', r1,r2,r3));
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-RLS-01 another customer saw %', t; END IF; n := n + 1;
  FOR t IN SELECT pg_temp.run(x, format('select count(*)::text from mymeal.recipes where id in (%L,%L,%L)', r1,r2,r3)) FROM unnest(ARRAY[ops,sup,ai,di]) x LOOP
    IF t <> '3' THEN RAISE EXCEPTION 'FAIL staff see % dishes', t; END IF; n := n + 1;
  END LOOP;
  FOR t IN SELECT pg_temp.run(x, format('with u as (update mymeal.recipes set name = name where id = %L returning 1) select count(*)::text from u', r1)) FROM unnest(ARRAY[c1,ck,ops,di]) x LOOP
    IF t <> '0' AND t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL a dish was changed (%)', t; END IF; n := n + 1;
  END LOOP;
  SELECT count(*) INTO c FROM pg_policies WHERE schemaname = 'mymeal' AND policyname IN ('recipes_select','recipes_write','recipe_ingredients_write','plans_select','consent_select')
    AND qual LIKE '%SELECT mymeal.is_admin(%' AND qual !~* 'exists';
  IF c <> 5 THEN RAISE EXCEPTION 'FAIL AC-PLN-44 the staff check still runs for every row (% of 5)', c; END IF; n := n + 1;

  -- ===== AC-ADM-39: staff see which home got no plan, until it has one =====
  INSERT INTO mymeal.validation_log (rule_id, plan_id, outcome, detail, created_at) VALUES
    ('GENERATION_REJECTED', NULL, 'escalated', jsonb_build_object('householdId', h3), now() - interval '2 hours'),
    ('GENERATION_REJECTED', NULL, 'escalated', jsonb_build_object('householdId', h3), now() - interval '1 hour'),
    ('GENERATION_REJECTED', NULL, 'escalated', jsonb_build_object('householdId', h2), now() - interval '1 hour'),   -- h2 has a newer plan
    ('GENERATION_REJECTED', NULL, 'escalated', '{"householdId": "not-an-id"}', now()), ('GENERATION_REJECTED', NULL, 'escalated', NULL, now());
  j := pg_temp.run(ai, 'select mymeal.admin_safety()::text')::jsonb;
  SELECT count(*) INTO c FROM jsonb_array_elements(j->'blocks') b WHERE b->>'code' = mymeal.household_code(h3);
  IF c <> 2 THEN RAISE EXCEPTION 'FAIL AC-ADM-39 the safety log names the home % times', c; END IF; n := n + 1;
  j := pg_temp.run(ops, 'select mymeal.admin_queue()::text')::jsonb->'noPlan';
  SELECT count(*) INTO c FROM jsonb_array_elements(j) b WHERE b->>'householdId' = h3::text AND b->>'code' = mymeal.household_code(h3);
  IF c IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-39 the work list shows the home % times (%)', c, j; END IF; n := n + 1;
  IF j::text LIKE '%' || h2 || '%' THEN RAISE EXCEPTION 'FAIL AC-ADM-39 a home that has a plan is listed'; END IF; n := n + 1;
  IF pg_temp.run(sup, 'select mymeal.admin_queue()::text')::jsonb->'noPlan' <> '[]' THEN RAISE EXCEPTION 'FAIL support sees the list'; END IF; n := n + 1;
  INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (h3,today+2,today+8,'validated','e','p');
  IF pg_temp.run(ops, 'select mymeal.admin_queue()::text')::jsonb->>'noPlan' LIKE '%' || h3 || '%' THEN RAISE EXCEPTION 'FAIL AC-ADM-39 still listed after a plan was made'; END IF; n := n + 1;

  -- ===== AC-ADM-14: bookings of one cook go one at a time, and accepting checks again =====
  INSERT INTO mymeal.assignments (id, household_id, status, start_date, meals, visit_start, visit_end) VALUES
    (a1,h1,'needs_assignment',today+1,'{lunch}','11:00','12:00'),(a2,h2,'needs_assignment',today+1,'{lunch}','11:30','12:30'),
    (a3,h3,'needs_assignment',today+1,'{dinner}','18:00','19:00'),(a4,h1,'needs_assignment',today+1,'{dinner}','18:00','19:00'),(a5,h2,'needs_assignment',today+1,'{dinner}','18:30','19:30');
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a1, ck));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL book %', t; END IF; n := n + 1;
  -- the lock is held to the end of the transaction, so a second booking of this cook waits for the first
  SELECT count(*) INTO c FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted
    AND (classid::bigint << 32) + objid::bigint = hashtextextended('cook_bookings:' || ck::text, 0);
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-14 booking a cook takes no lock (%)', c; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a2, ck));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 second booking %', t; END IF; n := n + 1;
  -- two bookings made at the same moment before 0105: only one can be accepted
  UPDATE mymeal.assignments SET status = 'requested', cook_id = ck WHERE id = a2;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a1));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL accept %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a2));
  IF t NOT LIKE 'ERR 23514 you already cook for another home at that time%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 accepted twice %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,false,''busy'')::text', a2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL decline %', t; END IF; n := n + 1;
  -- a clash staff allowed with a reason can still be accepted, in either order
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a3, ck)) || pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L,''Same building'')::text', a5, ck));
  IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL override %', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a5)) || pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a3));
  IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 an allowed clash was refused %', t; END IF; n := n + 1;
  -- covering two homes for one day is a clash too
  t := pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L)::text', a3, today+1, ck2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL cover %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L)::text', a5, today+1, ck2));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 one cook covers two homes at once %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L)::text', a3, today+1, ck2)) || pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L,''Same building'')::text', a5, today+1, ck2));
  IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL cover saved again, or allowed with a reason %', t; END IF; n := n + 1;

  -- ===== AC-SUB-19: a trial that is over cannot confirm, though nothing marked it expired =====
  UPDATE mymeal.billing_settings SET enforce_access = true, trial_days = 7;
  t := pg_temp.run(c1, format('select mymeal.start_trial(%L)::text', h1));
  SELECT id INTO s FROM mymeal.subscriptions WHERE household_id = h1;
  UPDATE mymeal.subscriptions SET trial_ends_on = today - 1, period_ends_on = today - 1 WHERE id = s;
  t := pg_temp.run(c1, format('select mymeal.confirm_plan(%L)::text', p1));
  IF t NOT LIKE 'ERR 23514 choose a plan%' THEN RAISE EXCEPTION 'FAIL AC-SUB-19 a trial that is over confirmed (%)', t; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET period_ends_on = today + 5 WHERE id = s;   -- the two dates disagree: the trial date counts, as for the cook
  t := pg_temp.run(c1, format('select mymeal.confirm_plan(%L)::text', p1));
  IF t NOT LIKE 'ERR 23514 choose a plan%' THEN RAISE EXCEPTION 'FAIL AC-SUB-19 the trial date is not the one checked (%)', t; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET trial_ends_on = today, period_ends_on = today WHERE id = s;
  t := pg_temp.run(c1, format('select mymeal.confirm_plan(%L)::text', p1));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-19 the last trial day was refused (%)', t; END IF; n := n + 1;

  -- ===== AC-ADM-14: a paused home keeps its cook and the hour, so it can resume without a double booking =====
  t := pg_temp.run(ops, format('select mymeal.move_assignment(%L,''active'')::text', a1)) || pg_temp.run(ops, format('select mymeal.set_service(%L,''paused'',''Family away'')::text', h1));
  IF t LIKE '%ERR%' OR (SELECT status FROM mymeal.assignments WHERE id = a1) <> 'paused' THEN RAISE EXCEPTION 'FAIL pause %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a2, ck));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 a paused home lost its hour (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a2, ck2));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL a free cook was refused %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L)::text', a2, today+3, ck));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 one day cover took a paused home''s hour (%)', t; END IF; n := n + 1;
  -- the paused home itself is not offered to a second cook without a warning
  INSERT INTO mymeal.assignments (id, household_id, status, start_date, meals, visit_start, visit_end) VALUES
    (a6,h1,'needs_assignment',today+1,'{lunch}','13:00','14:00'),(a7,h3,'needs_assignment',today+1,'{lunch}','11:00','12:00');
  t := pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a6, ck2));
  IF t NOT LIKE 'ERR 23514 clash: home_covered%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 a paused home got a second cook (%)', t; END IF; n := n + 1;
  -- asked before this update: the cook cannot accept over a paused home
  UPDATE mymeal.assignments SET status = 'requested', cook_id = ck WHERE id = a7;
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a7));
  IF t NOT LIKE 'ERR 23514 you already cook for another home at that time%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 accepted over a paused home (%)', t; END IF; n := n + 1;
  -- the cook covering a home for one day keeps that day while the home is paused
  UPDATE mymeal.assignments SET status = 'active' WHERE id = a3;
  UPDATE mymeal.assignments SET status = 'paused' WHERE id = a3;
  t := pg_temp.run(ops, format('select mymeal.change_for_day(%L,%L,%L)::text', a5, today+1, ck2));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 a paused day cover lost its hour (%)', t; END IF; n := n + 1;
  -- staff can still give the hour away with a reason, and the cook can accept it
  t := pg_temp.run(ck, format('select mymeal.respond_assignment(%L,false,''busy'')::text', a7)) || pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L,''Long pause'')::text', a7, ck))
    || pg_temp.run(ck, format('select mymeal.respond_assignment(%L,true)::text', a7));
  IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 a reason did not free the hour %', t; END IF; n := n + 1;
  UPDATE mymeal.assignments SET status = 'cancelled' WHERE id = a7;
  t := pg_temp.run(c1, format('select mymeal.resume_subscription(%L)::text', s));
  SELECT count(*) INTO c FROM mymeal.assignments WHERE cook_id = ck AND status IN ('requested','accepted','active') AND visit_start < '12:00' AND '11:00' < visit_end;
  IF t LIKE 'ERR%' OR c <> 1 OR (SELECT status FROM mymeal.assignments WHERE id = a1) <> 'active' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 resume (% bookings) %', c, t; END IF; n := n + 1;
  -- a cancelled home gives the hour back
  t := pg_temp.run(ops, format('select mymeal.set_service(%L,''cancelled'',''Moved'')::text', h1));
  INSERT INTO mymeal.assignments (id, household_id, status, start_date, meals, visit_start, visit_end) VALUES (a8,h3,'needs_assignment',today+1,'{lunch}','11:00','12:00');
  t := t || pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a8, ck));
  IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL a cancelled home still holds the hour %', t; END IF; n := n + 1;

  -- ===== AC-SUB-16: a family can resume when their cook has left in the meantime; staff see the home needs a cook =====
  FOREACH why IN ARRAY ARRAY['off','suspended','deleted','replaced','ended','kept'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid(); sx := gen_random_uuid(); ax := gen_random_uuid(); px := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK X');
    INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (px,hx,'X','self',true);
    INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (hx,px,'given','1',cx);
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on) VALUES (sx,hx,'active','weekly',today+5);
    INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, end_date, meals, visit_start, visit_end) VALUES
      (ax,hx,kx,'active',today-9,CASE why WHEN 'ended' THEN today-1 ELSE today+20 END,'{lunch,dinner}','07:00','08:00');
    INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (gen_random_uuid(),hx,today,today+6,'confirmed','e','p');
    INSERT INTO mymeal.meals (plan_id, slot_date, slot, recipe_id, engine_version, prompt_version, checked_at)
      SELECT id, today+3, 'lunch', r1, 'e', 'p', clock_timestamp() FROM mymeal.meal_plans WHERE household_id = hx;
    INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) SELECT m.id, px, 1 FROM mymeal.meals m JOIN mymeal.meal_plans p ON p.id = m.plan_id WHERE p.household_id = hx;
    t := pg_temp.run(ops, format('select mymeal.set_service(%L,''paused'',''Away'')::text', hx));
    IF why IN ('off','replaced','ended') THEN UPDATE mymeal.users SET active = false WHERE id = kx;
    ELSIF why = 'suspended' THEN UPDATE mymeal.cook_profiles SET suspended = true WHERE user_id = kx;
    ELSIF why = 'deleted' THEN t := t || pg_temp.run(ops, format('select mymeal.delete_cook(%L)::text', kx)); END IF;
    -- staff already found someone for lunch, so only dinner still needs a cook
    IF why = 'replaced' THEN INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (hx,ck2,'accepted',today+1,'{lunch}','07:00','08:00'); END IF;
    t := t || pg_temp.run(cx, format('select mymeal.resume_subscription(%L)::text', sx));
    IF t LIKE '%ERR%' OR (SELECT status FROM mymeal.subscriptions WHERE id = sx) <> 'active' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 cook %: the family cannot resume (%)', why, t; END IF; n := n + 1;
    IF NOT EXISTS (SELECT 1 FROM mymeal.meals m JOIN mymeal.meal_plans p ON p.id = m.plan_id WHERE p.household_id = hx AND m.status = 'scheduled') THEN RAISE EXCEPTION 'FAIL AC-SUB-16 cook %: meals did not come back', why; END IF; n := n + 1;
    SELECT string_agg(a.status || coalesce(' ' || (a.cook_id = kx), '') || ' ' || a.meals::text || ' ' || (a.start_date - today) || ' ' || coalesce((a.end_date - today)::text, '-'), '; ' ORDER BY a.status, a.start_date) INTO t
      FROM mymeal.assignments a WHERE a.household_id = hx AND a.cook_id IS DISTINCT FROM ck2;
    IF t IS DISTINCT FROM (CASE why WHEN 'kept' THEN 'active true {lunch,dinner} -9 20' WHEN 'replaced' THEN 'cancelled true {lunch,dinner} -9 20; needs_assignment {dinner} 1 20'
        WHEN 'ended' THEN 'cancelled true {lunch,dinner} -9 -1' ELSE 'cancelled true {lunch,dinner} -9 20; needs_assignment {lunch,dinner} 1 20' END) THEN
      RAISE EXCEPTION 'FAIL AC-SUB-16 cook %: bookings are %', why, t; END IF; n := n + 1;
    SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cx AND message LIKE 'Your cook is not available any more%';
    IF c <> (CASE WHEN why IN ('kept','ended') THEN 0 ELSE 1 END) THEN RAISE EXCEPTION 'FAIL AC-SUB-16 cook %: the family was told % times', why, c; END IF; n := n + 1;
  END LOOP;

  -- days the other bookings do not cover still need a cook, and only those days (service restarts tomorrow)
  FOREACH why IN ARRAY ARRAY['starts later','ends today','ends later','in a row','two cooks left','one meal each'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid(); sx := gen_random_uuid(); px := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx,px]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX'),(px,'cook','PX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved'),(px,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK Y');
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on) VALUES (sx,hx,'active','weekly',today+9);
    INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, end_date, meals, visit_start, visit_end)
      SELECT hx, x.k, 'active', x.f, x.u, x.m::text[], '07:00', '08:00' FROM (VALUES
        (kx, today-9, CASE why WHEN 'in a row' THEN today+2 WHEN 'two cooks left' THEN today+20 END, CASE why WHEN 'one meal each' THEN '{lunch,dinner}' ELSE '{lunch}' END),
        (CASE why WHEN 'two cooks left' THEN px ELSE kx END, today+3, NULL::date, '{lunch}')) x(k, f, u, m)
      WHERE x.f < today OR why IN ('in a row','two cooks left');
    t := pg_temp.run(ops, format('select mymeal.set_service(%L,''paused'',''Away'')::text', hx));
    UPDATE mymeal.users SET active = false WHERE id IN (kx,px);
    IF why IN ('starts later','ends today','ends later','one meal each') THEN
      INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, end_date, meals, visit_start, visit_end) VALUES (hx, ck2, 'accepted',
        CASE why WHEN 'starts later' THEN today+5 WHEN 'one meal each' THEN today+5 ELSE today END, CASE why WHEN 'ends today' THEN today WHEN 'ends later' THEN today+4 END, '{lunch}', '07:00', '08:00');
    END IF;
    t := t || pg_temp.run(cx, format('select mymeal.resume_subscription(%L)::text', sx));
    IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 %: %', why, t; END IF; n := n + 1;
    SELECT string_agg(a.meals::text || ' ' || (a.start_date - today) || ' ' || coalesce((a.end_date - today)::text, '-'), '; ' ORDER BY a.start_date, a.meals, a.end_date) INTO t
      FROM mymeal.assignments a WHERE a.household_id = hx AND a.status = 'needs_assignment';
    IF t IS DISTINCT FROM (CASE why WHEN 'starts later' THEN '{lunch} 1 4' WHEN 'ends today' THEN '{lunch} 1 -' WHEN 'ends later' THEN '{lunch} 5 -'
        WHEN 'in a row' THEN '{lunch} 1 2; {lunch} 3 -' WHEN 'one meal each' THEN '{dinner} 1 -; {lunch} 1 4' END) AND why <> 'two cooks left' THEN
      RAISE EXCEPTION 'FAIL AC-SUB-16 %: days without a cook are %', why, t; END IF; n := n + 1;
    -- whichever of two overlapping bookings ends first, every day is listed exactly once
    SELECT count(*) INTO c FROM generate_series(1, 30) d WHERE (SELECT count(*) FROM mymeal.assignments a WHERE a.household_id = hx AND 'lunch' = ANY (a.meals)
      AND a.status IN ('needs_assignment','accepted') AND a.start_date <= today + d AND coalesce(a.end_date, 'infinity') >= today + d) <> 1;
    IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-SUB-16 %: % days are missing or listed twice (%)', why, c, t; END IF; n := n + 1;
    SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cx AND message LIKE 'Your cook is not available any more%';
    IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-16 %: the family was told % times', why, c; END IF; n := n + 1;
  END LOOP;

  -- ===== AC-SUB-18: a family that cancels while paused gives the cook's hour back =====
  FOREACH why IN ARRAY ARRAY['weekly','trial','active'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid(); sx := gen_random_uuid(); ax := gen_random_uuid(); a8 := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK Z');
    UPDATE mymeal.assignments SET status = 'cancelled' WHERE household_id = h3 AND status <> 'completed';   -- h3 is the home that wants the hour
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, is_trial, trial_ends_on, period_ends_on)
      VALUES (sx,hx,'active',CASE WHEN why <> 'trial' THEN 'weekly' END,why = 'trial',CASE WHEN why = 'trial' THEN today+5 END,today+5);
    INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES
      (ax,hx,kx,'active',today-1,'{lunch}','11:00','12:00'),(a8,h3,NULL,'needs_assignment',today+1,'{lunch}','11:00','12:00');
    t := '';
    IF why <> 'active' THEN t := pg_temp.run(ops, format('select mymeal.set_service(%L,''paused'',''Away'')::text', hx)); END IF;
    t := t || pg_temp.run(cx, format('select mymeal.cancel_subscription(%L)::text', sx)) || pg_temp.run(ops, format('select mymeal.assign_cook(%L,%L)::text', a8, kx));
    IF why = 'active' THEN   -- not paused: the cook keeps the home to the end of the paid period
      IF t NOT LIKE '%clash: cook_busy%' OR (SELECT status FROM mymeal.assignments WHERE id = ax) <> 'active' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 a running service lost its cook (%)', t; END IF;
    ELSIF t LIKE '%ERR%' OR (SELECT status FROM mymeal.assignments WHERE id = ax) <> 'cancelled' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 % cancelled while paused still holds the hour (%)', why, t; END IF;
    n := n + 1;
  END LOOP;

  -- ===== AC-SUB-16, 18: a meal the pause came too late to stop is still cooked =====
  FOREACH why IN ARRAY ARRAY['family cancels','staff paused','cook left','cook left, visit over'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid(); sx := gen_random_uuid(); ax := gen_random_uuid(); px := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK W');
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on) VALUES (sx,hx,'active','weekly',today+5);
    INSERT INTO mymeal.payments (subscription_id, amount_paise, status, gateway_ref) VALUES (sx,100,'captured','ref-' || sx);
    INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES
      (ax,hx,kx,'active',today-3,'{lunch,dinner}',CASE why WHEN 'cook left, visit over' THEN '00:00' ELSE '23:00' END::time,CASE why WHEN 'cook left, visit over' THEN '00:00:01' ELSE '23:59:59' END::time);
    INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (px,hx,today,today+6,'confirmed','e','p');
    -- lunch was served; dinner today is past its cut-off; the later dinners are stopped by the pause
    INSERT INTO mymeal.meals (plan_id, slot_date, slot, recipe_id, status, engine_version, prompt_version, checked_at)
      VALUES (px,today,'lunch',r1,'served','e','p',clock_timestamp()),(px,today,'dinner',r1,'scheduled','e','p',clock_timestamp()),(px,today+3,'dinner',r1,'scheduled','e','p',clock_timestamp());
    t := CASE why WHEN 'family cancels' THEN pg_temp.run(cx, format('select mymeal.pause_subscription(%L)::text', sx)) ELSE pg_temp.run(ops, format('select mymeal.set_service(%L,''paused'',''Away'')::text', hx)) END;
    IF why LIKE 'cook left%' THEN
      UPDATE mymeal.users SET active = false WHERE id = kx;
      t := t || pg_temp.run(cx, format('select mymeal.resume_subscription(%L)::text', sx));
    ELSE t := t || pg_temp.run(cx, format('select mymeal.cancel_subscription(%L)::text', sx)); END IF;
    IF t LIKE '%ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 %: %', why, t; END IF;
    SELECT string_agg(a.status || ' ' || a.meals::text || ' ' || (a.start_date - today) || ' ' || coalesce((a.end_date - today)::text, '-'), '; ' ORDER BY a.status, a.start_date) INTO t FROM mymeal.assignments a WHERE a.household_id = hx;
    IF t IS DISTINCT FROM (CASE why WHEN 'family cancels' THEN 'active {lunch,dinner} -3 0' WHEN 'staff paused' THEN 'cancelled {lunch,dinner} -3 -'
        WHEN 'cook left' THEN 'cancelled {lunch,dinner} -3 -; needs_assignment {dinner} 0 -; needs_assignment {lunch} 1 -' ELSE 'cancelled {lunch,dinner} -3 -; needs_assignment {lunch,dinner} 1 -' END) THEN
      RAISE EXCEPTION 'FAIL AC-SUB-18 %: bookings are %', why, t; END IF; n := n + 1;
    SELECT count(*) INTO c FROM mymeal.cook_meals(kx, today) x JOIN mymeal.meals m ON m.id = x.meal_id WHERE m.slot = 'dinner';
    IF c <> (CASE why WHEN 'family cancels' THEN 1 ELSE 0 END) THEN RAISE EXCEPTION 'FAIL AC-SUB-18 %: the cook has % dinners today', why, c; END IF; n := n + 1;
  END LOOP;

  -- ===== AC-SUB-18: with only paid homes served, a cancelled home keeps its cook to the last paid day and no longer =====
  FOREACH why IN ARRAY ARRAY['paid','payment failed','never paid','trial','staff cancelled','expired'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid(); sx := gen_random_uuid(); px := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK U');
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, is_trial, trial_ends_on, period_ends_on)
      VALUES (sx,hx,'active',CASE WHEN why <> 'trial' THEN 'weekly' END,why = 'trial',CASE WHEN why = 'trial' THEN today+5 END,today+5);
    IF why NOT IN ('never paid','trial') THEN
      INSERT INTO mymeal.payments (subscription_id, amount_paise, status, gateway_ref) VALUES (sx,100,CASE why WHEN 'payment failed' THEN 'failed' ELSE 'captured' END,'ref-' || sx); END IF;
    INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES (hx,kx,'active',today-3,'{dinner}','19:00','20:00');
    INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (px,hx,today,today+6,'confirmed','e','p');
    INSERT INTO mymeal.meals (plan_id, slot_date, slot, recipe_id, engine_version, prompt_version, checked_at) SELECT px, today + d, 'dinner', r1, 'e', 'p', clock_timestamp() FROM generate_series(1,6) d;
    IF why = 'expired' THEN UPDATE mymeal.subscriptions SET status = 'expired' WHERE id = sx; t := '';
    ELSIF why = 'staff cancelled' THEN t := pg_temp.run(ops, format('select mymeal.set_service(%L,''cancelled'',''Moved'')::text', hx));
    ELSE t := pg_temp.run(cx, format('select mymeal.cancel_subscription(%L)::text', sx)); END IF;
    IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 %: %', why, t; END IF;
    SELECT coalesce(string_agg(d::text, ',' ORDER BY d), 'none') INTO t FROM generate_series(1,6) d WHERE EXISTS (SELECT 1 FROM mymeal.cook_meals(kx, today + d));
    IF t <> (CASE why WHEN 'paid' THEN '1,2,3,4,5' ELSE 'none' END) THEN RAISE EXCEPTION 'FAIL AC-SUB-18 % plan cancelled: the cook comes on days %', why, t; END IF; n := n + 1;
  END LOOP;

  -- ===== AC-ADM-13: filling some days leaves the home's other days waiting =====
  FOREACH why IN ARRAY ARRAY['first gap','part of a gap','no end date','old entry'] LOOP
    hx := gen_random_uuid(); cx := gen_random_uuid(); kx := gen_random_uuid();
    INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cx,kx]) x;
    INSERT INTO mymeal.users (id, role, full_name) VALUES (cx,'customer','CX'),(kx,'cook','KX') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
    INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (kx,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (hx,cx,'MOCK V');
    INSERT INTO mymeal.assignments (household_id, status, start_date, end_date, meals, visit_start, visit_end)
      SELECT hx, 'needs_assignment', today + x.f, today + x.u, '{lunch,dinner}', '19:00', '20:00' FROM (VALUES (1,4),(9,NULL),(-9,-5)) x(f, u) WHERE (x.f < 0) = (why = 'old entry');
    t := pg_temp.run(ops, format('select mymeal.assign_home(%L,''[{"meal":"dinner","visitStart":"19:00","visitEnd":"20:00"}]'',%L,%L,%L)::text', hx,
      today + CASE why WHEN 'part of a gap' THEN 2 ELSE 1 END, CASE why WHEN 'first gap' THEN today+4 WHEN 'part of a gap' THEN today+3 END, kx));
    IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 %: %', why, t; END IF;
    SELECT string_agg(a.status || ' ' || (a.start_date - today) || ' ' || coalesce((a.end_date - today)::text, '-'), '; ' ORDER BY a.start_date) INTO t
      FROM mymeal.assignments a WHERE a.household_id = hx AND 'dinner' = ANY (a.meals) AND a.status <> 'cancelled';
    IF t IS DISTINCT FROM (CASE why WHEN 'first gap' THEN 'requested 1 4; needs_assignment 9 -' WHEN 'part of a gap' THEN 'needs_assignment 1 1; requested 2 3; needs_assignment 4 4; needs_assignment 9 -'
        ELSE 'requested 1 -' END) THEN RAISE EXCEPTION 'FAIL AC-ADM-13 %: dinner is %', why, t; END IF; n := n + 1;
    SELECT count(*) INTO c FROM mymeal.assignments a WHERE a.household_id = hx AND a.meals = '{lunch}' AND a.status = 'needs_assignment';
    IF c <> (CASE why WHEN 'first gap' THEN 1 WHEN 'part of a gap' THEN 1 WHEN 'no end date' THEN 2 ELSE 1 END) THEN RAISE EXCEPTION 'FAIL AC-ADM-13 %: lunch waits % times', why, c; END IF; n := n + 1;
  END LOOP;

  -- ===== AC-ADM-14: a leave replacement can also be saved with a reason =====
  UPDATE mymeal.assignments SET status = 'cancelled' WHERE cook_id IN (ck, ck2);
  a1 := gen_random_uuid(); a2 := gen_random_uuid();
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end) VALUES
    (a1,h1,ck,'active',today,'{lunch}','11:00','12:00'),(a2,h2,ck2,'paused',today,'{lunch}','11:00','12:00');
  INSERT INTO mymeal.cook_leave (cook_id, day, status, reason) VALUES (ck,today+3,'approved','Other') RETURNING id INTO s;
  t := pg_temp.run(ops, format('select mymeal.cover_cook_leave(%L,%L,%L)::text', s, a1, ck2));
  IF t NOT LIKE 'ERR 23514 clash: cook_busy%' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 leave cover took a paused home''s hour (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cover_cook_leave(%L,%L,%L,''Away'')::text', s, a1, ck2));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL a cook covered leave (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.cover_cook_leave(%L,%L,%L,''That home is away'')::text', s, a1, ck2));
  IF t LIKE 'ERR%' OR (SELECT status FROM mymeal.cook_leave WHERE id = s) <> 'replacement_found'
     OR NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE action = 'change_cook_for_day' AND subject_user_id = ck2 AND details ->> 'reason' = 'That home is away') THEN
    RAISE EXCEPTION 'FAIL AC-ADM-14 a reason did not save the replacement, or is not logged (%)', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM pg_proc WHERE pronamespace = 'mymeal'::regnamespace AND proname = 'cover_cook_leave';
  IF c <> 1 OR has_function_privilege('anon', 'mymeal.cover_cook_leave(uuid,uuid,uuid,text)', 'execute') THEN RAISE EXCEPTION 'FAIL cover_cook_leave exists % times or is public', c; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

-- AC-PLN-24 and AC-ONB-26 in the cook's view. Needs migrations 0001..0059. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  -- which of the three meals the cook can see today, for example '1 2 3'
  CREATE FUNCTION pg_temp.seen(p_cook uuid, a uuid, b uuid, c uuid) RETURNS text LANGUAGE sql AS $f$
    select coalesce(string_agg(case v->>'mealId' when a::text then '1' when b::text then '2' when c::text then '3' end, ' ' order by v->>'slot'), '')
    from jsonb_array_elements(pg_temp.run(p_cook, 'select mymeal.cook_today()::text')::jsonb -> 'visits') v
  $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck]) x;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust'),(ck,'cook','Sunita')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck,'Baner','approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'MOCK home','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h,'A','self',true),(p2,h,'B','son',false);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p1,'given','1',cust),(h,p2,'given','1',cust);
  INSERT INTO mymeal.recipes (id, name, method, prep_minutes, engine_version, prompt_version) VALUES (rc,'Test dish','Cook it.',30,'e1','p1');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, today, today + 6, 'confirmed', 'e1', 'p1');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at) VALUES
    (m1, pl, rc, today, 'breakfast', 1, 'e1', 'p1', clock_timestamp()), (m2, pl, rc, today, 'dinner', 1, 'e1', 'p1', clock_timestamp()),
    (m3, pl, rc, today, 'lunch', 1, 'e1', 'p1', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (m1,p1,1),(m2,p1,1),(m2,p2,1),(m3,p2,1);
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, meals, start_date, visit_start, visit_end)
    VALUES (gen_random_uuid(), h, ck, 'accepted', ARRAY['breakfast','lunch','dinner'], today, '00:00', '23:59');

  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '1 2 3' THEN RAISE EXCEPTION 'FAIL a clean week is not all shown (%)', t; END IF; n := n + 1;

  -- a new allergy for A and the flag the save puts on the week: A's meals are held, B's own meal stays
  INSERT INTO mymeal.allergies (profile_id, allergen, severity) VALUES (p1,'peanut','severe');
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 1 WHERE id = pl;
  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '3' THEN RAISE EXCEPTION 'FAIL AC-ONB-26 flagged meals shown (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_visit(%L)::text', m1));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a held meal opened (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ck, format('select mymeal.cook_start_meal(%L)::text', m2));
  IF t NOT LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL a held meal started (%)', t; END IF; n := n + 1;

  -- a meal checked again after the change comes back
  UPDATE mymeal.meals SET checked_at = clock_timestamp() WHERE id = m1;
  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '1 3' THEN RAISE EXCEPTION 'FAIL a re-checked meal stayed held (%)', t; END IF; n := n + 1;

  -- without a flag, a change that is not about safety holds nothing
  UPDATE mymeal.meal_plans SET open_unsafe_flags = 0 WHERE id = pl;
  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '1 2 3' THEN RAISE EXCEPTION 'FAIL an unflagged week was held (%)', t; END IF; n := n + 1;

  -- withdrawn consent holds that person's meals, flag or not; consent given again releases them
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p2,'withdrawn','1',cust);
  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL AC-PLN-24 meals shown without consent (%)', t; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h,p2,'given','1',cust);
  t := pg_temp.seen(ck, m1, m2, m3);
  IF t <> '1 2 3' THEN RAISE EXCEPTION 'FAIL consent given again (%)', t; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

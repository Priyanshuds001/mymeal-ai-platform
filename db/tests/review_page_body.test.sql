-- MYAI-056. The review page gets the pace the customer picked, as the planner reads it (lib/plan-review/from-rows.ts paceOf).
-- Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  d date := mymeal.india_today(); r jsonb; n int := 0; w text; want numeric;
  cust uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); h uuid := gen_random_uuid(); me uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, diet]) x;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'Home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder, sex, age_years, height_cm, weight_kg, goal, target_weight_kg) VALUES (me, h, 'Asha', 'self', true, 'female', 34, 160, 72, 'lose', 65);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES (pl, h, d + 1, d + 7, 'pending_dietitian_review', true, 'e', 'p');
  FOR w, want IN SELECT * FROM (VALUES ('gentle', 0.25), ('steady', 0.5), ('faster', 0.75), (NULL, 0.4)) v(a, b) LOOP
    UPDATE mymeal.health_profiles SET pace = w, pace_kg_per_week = CASE WHEN w IS NULL THEN 0.4 END WHERE id = me;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', diet, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    r := mymeal.admin_review_plan(pl);
    IF (r #>> '{people,0,body,pace}')::numeric IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL pace % reads as %', w, r #>> '{people,0,body,pace}'; END IF; n := n + 1;
  END LOOP;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

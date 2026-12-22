-- Spec 021. Needs migrations 0001..0063. Run in one go; it always rolls back and ends "PASSED n assertions".
DO $t$
DECLARE
  n int := 0; t text; j jsonb;
  boss uuid := gen_random_uuid(); diet uuid := gen_random_uuid(); aiq uuid := gen_random_uuid(); cust uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); q uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); ml uuid := gen_random_uuid();
  al uuid; al2 uuid; al3 uuid;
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, diet, aiq, cust]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'ai_quality', active = true WHERE id = aiq;
  UPDATE mymeal.users SET role = 'dietitian', active = true WHERE id = diet;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'MOCK home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'Asha Rao', 'self', true), (q, h, 'Ravi', 'son', false);
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cust);
  INSERT INTO mymeal.allergies (profile_id, allergen, severity, typed, confirmed) VALUES (p, 'brinjal', 'severe', true, false) RETURNING id INTO al;
  INSERT INTO mymeal.allergies (profile_id, allergen, typed, confirmed) VALUES (p, 'groundnut oil', true, false) RETURNING id INTO al2;
  INSERT INTO mymeal.allergies (profile_id, allergen, typed, confirmed) VALUES (q, 'kiwi', true, false) RETURNING id INTO al3;
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, mymeal.india_today(), mymeal.india_today() + 6, 'confirmed', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version) VALUES (ml, pl, mymeal.india_today() + 2, 'lunch', 'e', 'p');
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (ml, p, 1);

  t := pg_temp.run(cust, 'select mymeal.admin_pending_allergies()::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-ALG-01 a customer listed (%)', t; END IF; n := n + 1;
  t := pg_temp.run(aiq, 'select mymeal.admin_pending_allergies()::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-ALG-01 ai_quality listed (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, 'select mymeal.admin_pending_allergies()::text');
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL the dietitian cannot list (%)', t; END IF;
  SELECT coalesce(jsonb_agg(x), '[]') INTO j FROM jsonb_array_elements(t::jsonb) x WHERE x ->> 'allergyId' IN (al::text, al2::text, al3::text);
  IF jsonb_array_length(j) <> 2 OR j::text LIKE '%kiwi%' THEN RAISE EXCEPTION 'FAIL AC-ALG-03 list (%)', j; END IF; n := n + 1;
  IF j::text LIKE '%Rao%' OR NOT (j -> 0 ? 'code') THEN RAISE EXCEPTION 'FAIL AC-ALG-02 more than needed (%)', j; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE actor_id = diet AND action = 'view_pending_allergies' AND subject_profile_id = p) THEN RAISE EXCEPTION 'FAIL AC-ALG-02 not audited'; END IF; n := n + 1;

  t := pg_temp.run(cust, format('select mymeal.admin_match_allergy(%L, ''{}'', ''{brinjal}'', ''mine'')::text', al));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-ALG-01 a customer matched (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{}'', ''{brinjal}'', '' '')::text', al));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL AC-ALG-04 no reason (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{}'', ''{}'', ''r'')::text', al));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL AC-ALG-06 matched to nothing (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{peanut}'', ''{unobtainium}'', ''r'')::text', al));
  IF t <> 'ERR 22023' OR (SELECT confirmed FROM mymeal.allergies WHERE id = al) THEN RAISE EXCEPTION 'FAIL AC-ALG-04 unknown ingredient (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{}'', ''{brinjal}'', ''asked the family'')::text', al));
  IF t LIKE 'ERR%' OR NOT EXISTS (SELECT 1 FROM mymeal.allergies WHERE id = al AND allergen = 'ingredient:brinjal' AND typed AND confirmed AND typed_text = 'brinjal') THEN
    RAISE EXCEPTION 'FAIL AC-ALG-05 ingredient match (%)', t; END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{peanut}'', ''{onion}'', ''oil and onion'')::text', al2));
  IF t LIKE 'ERR%' OR (SELECT count(*) FROM mymeal.allergies WHERE profile_id = p AND typed_text = 'groundnut oil' AND typed AND confirmed) <> 2 THEN
    RAISE EXCEPTION 'FAIL tag and ingredient together, both kept by saves (%)', t; END IF; n := n + 1;
  IF (SELECT open_unsafe_flags FROM mymeal.meal_plans WHERE id = pl) < 1 THEN RAISE EXCEPTION 'FAIL AC-ALG-07 plan not flagged'; END IF; n := n + 1;
  IF NOT mymeal.avoid_list(h) ? 'brinjal' OR mymeal.avoid_list(h)::text LIKE '%ingredient:%' THEN RAISE EXCEPTION 'FAIL AC-ALG-09 cook avoid list (%)', mymeal.avoid_list(h); END IF; n := n + 1;
  t := pg_temp.run(diet, format('select mymeal.admin_match_allergy(%L, ''{}'', ''{brinjal}'', ''again'')::text', al));
  IF t <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL matched twice (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, 'select mymeal.admin_pending_allergies()::text');
  IF t LIKE '%' || al::text || '%' THEN RAISE EXCEPTION 'FAIL a matched entry is still waiting'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

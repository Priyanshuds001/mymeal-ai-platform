-- Spec 025: what admin sees of unchecked dishes and leftovers. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; bad text := ''; t text; j jsonb; d date := mymeal.india_today();
  boss uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); p uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); pl uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ops, sup, ck, cu]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'operations', active = true WHERE id = ops;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'support', active = true WHERE id = sup;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = 'MOCK Cook' WHERE id = ck;
  UPDATE mymeal.users SET role = 'customer', active = true WHERE id = cu;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cu, 'MOCK home', 'MOCK area');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p, h, 'MOCK Asha', 'self', true);
  INSERT INTO mymeal.recipes (id, name, engine_version, prompt_version) VALUES (rc, 'MOCK dal', 'e', 'p');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, d - 40, d, 'in_progress', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version) VALUES
    (m1, pl, rc, d, 'lunch', 1, 'e', 'p'), (m2, pl, rc, d - 1, 'dinner', 1, 'e', 'p'), (m3, pl, rc, d - 20, 'lunch', 1, 'e', 'p');
  INSERT INTO mymeal.visit_logs (id, client_id, meal_id, household_id, cook_id, log, unchecked, uploaded_at) VALUES
    (l1, gen_random_uuid(), m1, h, ck, '{"note":"MOCK private note"}', ARRAY['MOCK Kheer'], now()),
    (l2, gen_random_uuid(), m2, h, ck, '{}', '{}', now()),                                        -- nothing to report
    (l3, gen_random_uuid(), m3, h, ck, '{}', '{}', now() - interval '20 days');
  INSERT INTO mymeal.leftover_entries (log_id, household_id, meal_id, profile_id, dish, portion) VALUES
    (l1, h, m1, p, 'MOCK dal', 0.5), (l1, h, m1, NULL, 'MOCK rice', 1), (l3, h, m3, NULL, 'MOCK roti', 2);

  t := pg_temp.run(sup, 'select mymeal.admin_visit_notes(7)::text');
  IF t = 'ERR 42501' THEN n := n + 1; ELSE bad := bad || ' [support read it: ' || t || ']'; END IF;
  t := pg_temp.run(cu, 'select mymeal.admin_visit_notes(7)::text');
  IF t = 'ERR 42501' THEN n := n + 1; ELSE bad := bad || ' [customer read it: ' || t || ']'; END IF;

  t := pg_temp.run(ops, 'select mymeal.admin_visit_notes(7)::text');
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAILED operations could not read: %', t; END IF;
  SELECT coalesce(jsonb_agg(x), '[]') INTO j FROM jsonb_array_elements(t::jsonb) x WHERE x->>'householdId' = h::text;
  IF jsonb_array_length(j) = 1 AND j->0->>'id' = l1::text THEN n := n + 1; ELSE bad := bad || ' [7 days: ' || j::text || ']'; END IF;
  IF j->0->'unchecked' = '["MOCK Kheer"]'::jsonb AND j->0->>'cook' = 'MOCK Cook' AND j->0->>'slot' = 'lunch' AND j->0->>'date' = d::text AND j->0->>'code' = mymeal.household_code(h)
    THEN n := n + 1; ELSE bad := bad || ' [fields: ' || j::text || ']'; END IF;
  IF jsonb_array_length(j->0->'leftovers') = 2 AND j->0->'leftovers' @> '[{"dish":"MOCK dal","portion":0.5,"person":"MOCK Asha"},{"dish":"MOCK rice","portion":1,"person":null}]'
    THEN n := n + 1; ELSE bad := bad || ' [leftovers: ' || j::text || ']'; END IF;
  IF t NOT LIKE '%private note%' THEN n := n + 1; ELSE bad := bad || ' [the cook note was returned]'; END IF;

  t := pg_temp.run(boss, 'select mymeal.admin_visit_notes(30)::text');
  SELECT coalesce(jsonb_agg(x), '[]') INTO j FROM jsonb_array_elements(t::jsonb) x WHERE x->>'householdId' = h::text;
  IF jsonb_array_length(j) = 2 AND j->0->>'id' = l1::text AND j->1->>'id' = l3::text THEN n := n + 1; ELSE bad := bad || ' [30 days: ' || j::text || ']'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED after % passes:%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

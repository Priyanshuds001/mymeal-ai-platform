-- Spec 022. Needs migrations 0001..0065. Run in one go; it always rolls back and ends "PASSED n assertions".
-- Every account and home here is made up inside the transaction.
DO $t$
DECLARE
  n int := 0; t text; j jsonb; d date := mymeal.india_today();
  boss uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); cook uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); h2 uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  pl uuid := gen_random_uuid(); past uuid := gen_random_uuid(); soon uuid := gen_random_uuid(); sub uuid := gen_random_uuid(); pay uuid := gen_random_uuid();
  ex uuid; del uuid; before jsonb;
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ops, cook, cust, other]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'operations', active = true WHERE id = ops;
  UPDATE mymeal.users SET role = 'cook', active = true, full_name = 'MOCK cook' WHERE id = cook;
  UPDATE mymeal.users SET full_name = 'Asha Rao', phone = '+919000000001' WHERE id = cust;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (cook, 'MOCK area', 'approved');
  INSERT INTO mymeal.households (id, owner_id, name, flat, area, whatsapp) VALUES (h, cust, 'MOCK Rao home', '12', 'Kothrud', '+919000000001'), (h2, other, 'MOCK other home', '9', 'Aundh', null);
  INSERT INTO mymeal.household_addresses (household_id, address_line) VALUES (h, '12 MOCK lane');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder, conditions) VALUES (p, h, 'Asha Rao', 'self', true, '{diabetes}'), (p2, h2, 'Other Person', 'self', true, '{}');
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (h, p, 'given', '1', cust);
  INSERT INTO mymeal.allergies (profile_id, allergen, typed, confirmed) VALUES (p, 'peanut', false, true);
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version, reasons) VALUES (pl, h, d - 7, d + 6, 'confirmed', 'e', 'p', '{medical condition}');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, status, engine_version, prompt_version, checked_at) VALUES (past, pl, d - 3, 'lunch', 'served', 'e', 'p', clock_timestamp()), (soon, pl, d + 3, 'lunch', 'scheduled', 'e', 'p', clock_timestamp());
  INSERT INTO mymeal.meal_eaters (meal_id, profile_id, portion) VALUES (past, p, 1), (soon, p, 1);
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (past, 'served', cook), (soon, 'scheduled', cust);
  INSERT INTO mymeal.assignments (household_id, cook_id, plan_id, status, meals) VALUES (h, cook, pl, 'active', '{lunch}');
  INSERT INTO mymeal.complaints (household_id, type, priority, detail, due_at, status, notes, opened_by) VALUES (h, 'other', 'normal', 'Asha has diabetes', now(), 'open', '{staff note}', cust);
  INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, is_trial, period_ends_on, payment_label) VALUES (sub, h, 'active', 'weekly', false, d - 1, 'asha@upi');
  INSERT INTO mymeal.payments (id, subscription_id, amount_paise, status, gateway_ref) VALUES (pay, sub, 100, 'captured', 'MOCK');
  INSERT INTO mymeal.invoices (payment_id, invoice_number) VALUES (pay, 'MOCK-' || pay);
  INSERT INTO mymeal.audit_log (actor_id, actor_role, subject_household_id, subject_profile_id, action, reason) VALUES (boss, 'super_admin', h, p, 'mock', 'Asha is diabetic');

  -- export
  t := pg_temp.run(cust, format('select mymeal.export_my_data(%L)::text', h));
  IF t <> 'ERR P0002' THEN RAISE EXCEPTION 'FAIL AC-EXP-03 exported without a request (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.request_export(%L)::text', h)); ex := t::uuid;
  t := pg_temp.run(other, format('select mymeal.export_my_data(%L)::text', h));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-EXP-03 another customer exported (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.export_my_data(%L)::text', h));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-EXP-01 export (%)', t; END IF; j := t::jsonb;
  IF NOT (j ?& ARRAY['home', 'members', 'consents', 'plans', 'eating', 'ratings', 'complaints', 'subscriptions', 'payments', 'invoices'])
     OR t NOT LIKE '%Asha Rao%' OR t NOT LIKE '%peanut%' OR t NOT LIKE '%MOCK-%' THEN RAISE EXCEPTION 'FAIL AC-EXP-01 content (%)', t; END IF; n := n + 1;
  IF t LIKE '%Other Person%' OR t LIKE '%staff note%' OR t LIKE '%MOCK cook%' THEN RAISE EXCEPTION 'FAIL AC-EXP-02 too much (%)', t; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.data_requests WHERE id = ex) <> 'done'
     OR NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE subject_household_id = h AND action = 'export_downloaded') THEN RAISE EXCEPTION 'FAIL AC-EXP-04'; END IF; n := n + 1;

  -- the request stops cooking, and cancelling restores it
  t := pg_temp.run(cust, format('select mymeal.request_delete(%L)::text', h));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL request (%)', t; END IF;
  IF (SELECT skip_reason FROM mymeal.meals WHERE id = soon) IS DISTINCT FROM 'deletion' OR (SELECT status FROM mymeal.meals WHERE id = past) <> 'served' THEN RAISE EXCEPTION 'FAIL AC-DEL-02 meals'; END IF; n := n + 1;
  BEGIN
    INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (h, d + 7, d + 13, 'draft', 'e', 'p');
    RAISE EXCEPTION 'FAIL AC-DEL-02 a new plan was made';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  t := pg_temp.run(cust, format('select mymeal.cancel_delete(%L)::text', h));
  IF (SELECT status FROM mymeal.meals WHERE id = soon) <> 'scheduled' THEN RAISE EXCEPTION 'FAIL AC-DEL-01 not restored (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.request_delete(%L)::text', h));
  SELECT id INTO del FROM mymeal.data_requests WHERE household_id = h AND kind = 'delete' AND status = 'requested';

  -- who may see and do it
  t := pg_temp.run(cust, 'select mymeal.admin_data_requests()::text');
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer listed requests (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ops, 'select mymeal.admin_data_requests()::text');
  IF t LIKE 'ERR%' OR t NOT LIKE '%' || del::text || '%' OR t LIKE '%Rao%' THEN RAISE EXCEPTION 'FAIL operations list (%)', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-DEL-07 operations erased (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL AC-DEL-07 a customer erased (%)', t; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t <> 'ERR 23514' THEN RAISE EXCEPTION 'FAIL AC-DEL-09 erased before due (%)', t; END IF; n := n + 1;
  UPDATE mymeal.data_requests SET run_after = d WHERE id = del;
  UPDATE mymeal.payments SET status = 'pending' WHERE id = pay;
  t := pg_temp.run(boss, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t <> 'ERR 23514' THEN RAISE EXCEPTION 'FAIL AC-DEL-09 erased with an unpaid payment (%)', t; END IF; n := n + 1;
  UPDATE mymeal.payments SET status = 'captured' WHERE id = pay;

  t := pg_temp.run(boss, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL the erase (%)', t; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.health_profiles WHERE household_id = h) OR EXISTS (SELECT 1 FROM mymeal.allergies WHERE profile_id = p)
     OR EXISTS (SELECT 1 FROM mymeal.household_addresses WHERE household_id = h) OR EXISTS (SELECT 1 FROM mymeal.meals WHERE id = soon)
     OR EXISTS (SELECT 1 FROM mymeal.meal_eaters WHERE meal_id = past) THEN RAISE EXCEPTION 'FAIL AC-DEL-03 rows left'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.households WHERE id = h AND (name <> 'Erased' OR flat IS NOT NULL OR area IS NOT NULL OR whatsapp IS NOT NULL OR erased_at IS NULL)) THEN RAISE EXCEPTION 'FAIL AC-DEL-03 home'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.users WHERE id = cust AND (full_name IS NOT NULL OR phone IS NOT NULL OR active))
     OR EXISTS (SELECT 1 FROM auth.users WHERE id = cust AND (email IS NOT NULL OR phone IS NOT NULL)) THEN RAISE EXCEPTION 'FAIL AC-DEL-05 sign-in'; END IF; n := n + 1;
  INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), cust || '@t.test'); n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.invoices WHERE payment_id = pay) OR EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE id = sub AND payment_label IS NOT NULL) THEN RAISE EXCEPTION 'FAIL AC-DEL-04 records'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.complaints WHERE household_id = h AND (detail IS NOT NULL OR notes <> '{}'))
     OR NOT EXISTS (SELECT 1 FROM mymeal.complaints WHERE household_id = h) THEN RAISE EXCEPTION 'FAIL AC-DEL-04 complaint text'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.audit_log WHERE subject_household_id = h AND action = 'mock' AND reason IS NOT NULL) THEN RAISE EXCEPTION 'FAIL AC-DEL-04 audit text'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.meals WHERE id = past AND recipe_id IS NULL) OR EXISTS (SELECT 1 FROM mymeal.meal_plans WHERE id = pl AND reasons <> '{}') THEN RAISE EXCEPTION 'FAIL the served visit kept for cook pay'; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.assignments WHERE household_id = h AND status <> 'cancelled')
     OR NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = cook AND message LIKE '%ended%') THEN RAISE EXCEPTION 'FAIL AC-DEL-06 cook'; END IF; n := n + 1;
  IF (SELECT status FROM mymeal.data_requests WHERE id = del) <> 'done'
     OR NOT EXISTS (SELECT 1 FROM mymeal.audit_log WHERE subject_household_id = h AND action = 'home_erased' AND actor_id = boss AND details ? 'erased') THEN RAISE EXCEPTION 'FAIL AC-DEL-08 audit'; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.health_profiles WHERE id = p2) THEN RAISE EXCEPTION 'FAIL another home was touched'; END IF; n := n + 1;
  BEGIN
    DELETE FROM mymeal.audit_log WHERE subject_household_id = h;
    RAISE EXCEPTION 'FAIL the audit log can be deleted after an erase';
  EXCEPTION WHEN insufficient_privilege THEN n := n + 1; END;
  t := pg_temp.run(boss, format('select mymeal.admin_erase_home(%L)::text', del));
  IF t <> 'ERR P0002' THEN RAISE EXCEPTION 'FAIL erased twice (%)', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

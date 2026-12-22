-- Spec 016 part B (AC-CKR-07, 08). Needs migrations 0001..0048. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; t text; j jsonb; today date := mymeal.india_today(); m0 date := date_trunc('month', mymeal.india_today())::date;
  cust uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); ck2 uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); boss uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); pl uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  -- the real database may already hold rates; this block rolls back
  DELETE FROM mymeal.cook_pay_rates;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ck, ck2, ops, boss]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'Cust'),(ck,'cook',NULL,'Sunita'),(ck2,'cook',NULL,'Other'),(ops,'admin','operations','Ops'),(boss,'admin','super_admin','Boss')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved'),(ck2,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'Kulkarni','Baner');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (pl, h, m0, m0 + 27, 'in_progress', 'e', 'p');
  INSERT INTO mymeal.meals (id, plan_id, slot_date, slot, engine_version, prompt_version) VALUES (m1, pl, m0, 'lunch', 'e', 'p'), (m2, pl, today, 'dinner', 'e', 'p');
  UPDATE mymeal.meals SET status = 'served' WHERE id IN (m1, m2);
  INSERT INTO mymeal.meal_status_events (meal_id, status, actor_id) VALUES (m1, 'served', ck), (m2, 'served', ck);

  -- AC-CKR-07 counts, and no amount before a rate is set
  j := pg_temp.run(ck, 'select mymeal.cook_earnings()::text')::jsonb;
  IF (j->>'visits')::int <> 2 OR (j->>'homes')::int <> 1 OR j->>'amountPaise' IS NOT NULL OR j->'days'->0->>'amountPaise' IS NOT NULL THEN RAISE EXCEPTION 'FAIL counts %', j; END IF; n := n + 1;
  IF (SELECT sum(x::int) FROM jsonb_array_elements_text(j->'weeks') x) <> 2 OR j::text LIKE '%Kulkarni%' THEN RAISE EXCEPTION 'FAIL weeks %', j; END IF; n := n + 1;
  j := pg_temp.run(ck2, 'select mymeal.cook_earnings()::text')::jsonb;
  IF (j->>'visits')::int <> 0 THEN RAISE EXCEPTION 'FAIL another cook sees visits %', j; END IF; n := n + 1;

  -- only an admin sets the rate or records a payment
  IF pg_temp.run(ck, format('select mymeal.set_cook_pay_rate(10000, %L)::text', m0)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL cook set the rate'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('select mymeal.record_cook_payout(%L, 500, %L, ''paid'')::text', ck, today)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL cook recorded a payment'; END IF; n := n + 1;
  t := pg_temp.run(boss, format('select mymeal.set_cook_pay_rate(10000, %L)::text', m0));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL admin rate %', t; END IF; n := n + 1;
  j := pg_temp.run(ck, 'select mymeal.cook_earnings()::text')::jsonb;
  IF (j->>'amountPaise')::int <> 20000 THEN RAISE EXCEPTION 'FAIL amount %', j; END IF; n := n + 1;

  -- a later rate does not change earlier visits, and a rate cannot be backdated once one exists
  t := pg_temp.run(boss, format('select mymeal.set_cook_pay_rate(15000, %L)::text', today + 1));
  j := pg_temp.run(ck, 'select mymeal.cook_earnings()::text')::jsonb;
  IF t <> 'ok' OR (j->>'amountPaise')::int <> 20000 THEN RAISE EXCEPTION 'FAIL past visits repriced % %', t, j; END IF; n := n + 1;
  IF pg_temp.run(boss, format('select mymeal.set_cook_pay_rate(1, %L)::text', today - 1)) <> 'ERR 22023' THEN RAISE EXCEPTION 'FAIL backdated rate'; END IF; n := n + 1;

  -- AC-CKR-08 payouts are what an admin recorded
  j := pg_temp.run(ck, 'select mymeal.cook_payouts()::text')::jsonb;
  IF j->>'next' IS NOT NULL OR jsonb_array_length(j->'history') <> 0 THEN RAISE EXCEPTION 'FAIL empty payouts %', j; END IF; n := n + 1;
  -- since 0048 a typed amount is not accepted from the apps; the week's amount is recorded by record_week_payout (admin_cook_work test)
  INSERT INTO mymeal.cook_payouts (cook_id, amount_paise, paid_on, status) VALUES (ck, 20000, today + 2, 'processing') RETURNING id::text INTO t;
  n := n + 1;
  j := pg_temp.run(ck, 'select mymeal.cook_payouts()::text')::jsonb;
  IF (j->'next'->>'amountPaise')::int <> 20000 OR jsonb_array_length(j->'history') <> 1 THEN RAISE EXCEPTION 'FAIL next payout %', j; END IF; n := n + 1;
  IF pg_temp.run(boss, format('select mymeal.mark_cook_payout_paid(%L)::text', t)) <> 'ok' THEN RAISE EXCEPTION 'FAIL mark paid'; END IF; n := n + 1;
  j := pg_temp.run(ck, 'select mymeal.cook_payouts()::text')::jsonb;
  IF j->>'next' IS NOT NULL OR j->'history'->0->>'status' <> 'paid' THEN RAISE EXCEPTION 'FAIL paid %', j; END IF; n := n + 1;
  j := pg_temp.run(ck2, 'select mymeal.cook_payouts()::text')::jsonb;
  IF jsonb_array_length(j->'history') <> 0 THEN RAISE EXCEPTION 'FAIL another cook sees payments'; END IF; n := n + 1;
  IF pg_temp.run(ck, format('update mymeal.cook_payouts set amount_paise = 1 where cook_id = %L returning 1', ck)) <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL cook wrote a payment'; END IF; n := n + 1;
  IF has_function_privilege('anon', 'mymeal.cook_earnings()', 'execute') OR has_function_privilege('anon', 'mymeal.record_cook_payout(uuid,integer,date,text)', 'execute') THEN RAISE EXCEPTION 'FAIL anon can run'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

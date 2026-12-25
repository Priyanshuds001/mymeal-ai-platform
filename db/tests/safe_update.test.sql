-- A family pays while Supabase's block on "update without where" is on (safeupdate, loaded for every request that comes through its API).
-- AC-SUB-08, 11, 13, 16, 17, 18, 20. Needs migration 0107. The block covers this whole session, so every UPDATE and DELETE below has a WHERE.
load 'safeupdate';
DO $t$
DECLARE
  n int := 0;  c int;  r text;  first_no int;  last_no int;
  today date := mymeal.india_today();
  cust uuid := gen_random_uuid();  h uuid := gen_random_uuid();  sub uuid;
BEGIN
  CREATE FUNCTION pg_temp.run_as(p_role text, p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
    EXECUTE format('set local role %I', p_role);
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR ' || SQLSTATE || ' ' || SQLERRM;
  END $f$;

  -- the block must really be on, or this file proves nothing
  BEGIN
    EXECUTE 'update mymeal.billing_settings set trial_days = trial_days';
    RAISE EXCEPTION 'FAIL the block on updates without a where is not on';
  EXCEPTION WHEN cardinality_violation THEN n := n + 1;
  END;

  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cust, 'Kulkarni', 'Baner');
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 150000, true), ('monthly', 500000, true)
    ON CONFLICT (kind) DO UPDATE SET price_paise = EXCLUDED.price_paise, active = EXCLUDED.active;

  -- ===== trial, then the first payment =====
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.start_trial(%L)::text', h));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-02 the trial did not start (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('authenticated', cust, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h, 'weekly'));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-08 the checkout did not open (%)', r; END IF;  n := n + 1;
  sub := r::uuid;
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt1', sub, 'captured', 'pay_1'));
  IF r IS DISTINCT FROM 'captured' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a correct payment was not recorded (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub AND status = 'active' AND NOT is_trial AND period_ends_on >= today + 7;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-11 the family paid but the plan is not on'; END IF;  n := n + 1;

  -- ===== change plan, renew, and the invoice numbers follow on =====
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.change_plan(%L, %L)::text', sub, 'monthly'));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-17 the plan change was refused (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 500000, %L)', 'evt2', sub, 'captured', 'pay_2'));
  IF r IS DISTINCT FROM 'captured' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a renewal was not recorded (%)', r; END IF;  n := n + 1;
  SELECT count(*), min(substr(i.invoice_number, 5)::int), max(substr(i.invoice_number, 5)::int) INTO c, first_no, last_no
    FROM mymeal.invoices i JOIN mymeal.payments p ON p.id = i.payment_id WHERE p.subscription_id = sub AND p.gateway_ref IN ('pay_1', 'pay_2');
  IF c <> 2 OR last_no <> first_no + 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-13 two payments did not make two invoices in a row (%, % to %)', c, first_no, last_no; END IF;  n := n + 1;

  -- ===== the rest of a paid plan's life =====
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.pause_subscription(%L)::text', sub));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 the pause was refused (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.resume_subscription(%L)::text', sub));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 the resume was refused (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 500000, %L)', 'evt3', sub, 'failed', 'pay_3'));
  IF r IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a failed renewal was not recorded (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.cancel_subscription(%L)::text', sub));
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 the cancel was refused (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, 'select mymeal.expire_subscriptions()::text');
  IF r LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL AC-SUB-19 ending finished plans was refused (%)', r; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

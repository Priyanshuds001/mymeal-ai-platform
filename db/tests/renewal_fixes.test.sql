-- 0126: renewing, cancelling and pausing fit together (AC-SUB-16, 18, 19, 20, 25, 26). Made-up data; the final RAISE rolls everything back.
load 'safeupdate';
DO $t$
DECLARE
  n int := 0; r text; today date := mymeal.india_today(); cust uuid := gen_random_uuid(); ops uuid := gen_random_uuid(); h uuid := gen_random_uuid(); s uuid; pl uuid;
  x mymeal.subscriptions; k record;
BEGIN
  CREATE FUNCTION pg_temp.run_as(p_role text, p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role, 'aal', 'aal2')::text, true);
    EXECUTE format('set local role %I', p_role); EXECUTE p_sql INTO res; RESET ROLE; RETURN res;
  EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR ' || SQLSTATE;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT i, i || '@t.test' FROM unnest(ARRAY[cust, ops]) i;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'C'), (ops,'admin','operations','O')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'MOCK');
  UPDATE mymeal.billing_settings SET grace_days = 3, enforce_access = true WHERE only_row;
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('daily', 25000, true), ('weekly', 150000, true)
    ON CONFLICT (kind) DO UPDATE SET price_paise = EXCLUDED.price_paise, active = true;

  -- ===== a cancelled plan waits for no renewal, whoever cancels it, and the family can start again =====
  FOR k IN SELECT * FROM (VALUES
      ('family', cust, 'select mymeal.cancel_subscription(%1$L)::text'), ('staff', ops, 'select mymeal.set_service(%2$L, ''cancelled'', ''Asked'')::text'),
      ('data deletion', cust, 'select mymeal.request_delete(%2$L)::text'), ('home deleted', ops, 'select mymeal.delete_home(%2$L, ''Moved'')::text')) v(who, uid, sql) LOOP
    DELETE FROM mymeal.data_requests WHERE household_id = h;
    s := gen_random_uuid();
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on, created_at) VALUES (s, h, 'active', 'weekly', today + 2, clock_timestamp());
    PERFORM pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h));
    PERFORM pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 150000)', s, 'plink_' || k.who));
    r := pg_temp.run_as('service_role', null, format('select waiting::text from mymeal.last_payment_page(%L)', h));
    IF r IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAIL AC-SUB-26 %: the open renewal does not wait (%)', k.who, r; END IF; n := n + 1;
    r := pg_temp.run_as('authenticated', k.uid, format(k.sql, s, h));
    SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
    IF x.status <> 'cancelled' OR x.renewal_amount_paise IS NOT NULL OR x.renewal_kind IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SUB-18 % cancelled: % % %', k.who, r, x.status, x.renewal_amount_paise; END IF; n := n + 1;
    -- paid all the same: a person looks at it, and the next checkout is not told that a payment is on its way
    r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'late' || s, s, 'captured', 'pl' || s));
    r := r || ' ' || pg_temp.run_as('service_role', null, format('select waiting::text from mymeal.last_payment_page(%L)', h));
    IF r IS DISTINCT FROM 'late_capture_review false' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 % paid after cancelling: %', k.who, r; END IF; n := n + 1;
  END LOOP;

  -- ===== a failed try stops a pause only once the paid days are over =====
  s := gen_random_uuid();
  INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on) VALUES (s, h, 'active', 'weekly', today + 9);
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'f9', s, 'failed', 'fp9'));
  IF r <> 'failed' OR (SELECT grace_until FROM mymeal.subscriptions WHERE id = s) IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a plan that is not due got grace days (%)', r; END IF; n := n + 1;
  FOR k IN SELECT * FROM (VALUES (3, null), (0, null), (-1, 'ERR 23514')) v(ends, want) LOOP
    UPDATE mymeal.subscriptions SET status = 'active', paused_from = null, grace_until = null, period_ends_on = today + k.ends WHERE id = s;
    PERFORM pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'd' || k.ends, s, 'failed', 'dp' || k.ends));
    IF (SELECT grace_until FROM mymeal.subscriptions WHERE id = s) IS DISTINCT FROM today + 3 THEN RAISE EXCEPTION 'FAIL AC-SUB-20 no grace days, ending in %', k.ends; END IF; n := n + 1;
    r := pg_temp.run_as('authenticated', cust, format('select nullif(mymeal.pause_subscription(%L)::text, '''')', s));
    IF r IS DISTINCT FROM k.want OR (SELECT status FROM mymeal.subscriptions WHERE id = s) <> (CASE WHEN k.want IS NULL THEN 'paused' ELSE 'active' END) THEN RAISE EXCEPTION 'FAIL AC-SUB-16 pausing, ending in %: %', k.ends, r; END IF; n := n + 1;
  END LOOP;

  -- ===== a daily plan can be renewed on the day it resumes after a long pause; if it is not, it ends the next day =====
  UPDATE mymeal.subscriptions SET status = 'paused', plan_kind = 'daily', paused_from = today - 6, grace_until = null, period_ends_on = today - 6 WHERE id = s;
  PERFORM pg_temp.run_as('authenticated', cust, format('select mymeal.resume_subscription(%L)::text', s));
  PERFORM mymeal.daily_billing();
  r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h));
  SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
  IF r IS DISTINCT FROM '25000' OR x.status <> 'active' OR mymeal.pay_by(x) <> today THEN RAISE EXCEPTION 'FAIL AC-SUB-25 resumed late: % % pay by %', r, x.status, mymeal.pay_by(x); END IF; n := n + 1;
  -- pausing again without paying is refused, so resuming every day does not give free days
  r := pg_temp.run_as('authenticated', cust, format('select mymeal.pause_subscription(%L)::text', s));
  IF r IS DISTINCT FROM 'ERR 23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 paused again without paying (%)', r; END IF; n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 25000, %L)', 'dr', s, 'captured', 'drp'));
  SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
  IF r <> 'captured' OR x.period_ends_on <> today + 1 OR x.grace_until IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SUB-27 renewed on resuming: % to %', r, x.period_ends_on; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET grace_until = today - 1, period_ends_on = today - 7 WHERE id = s;   -- the next morning, unpaid
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'expired' THEN RAISE EXCEPTION 'FAIL AC-SUB-20 not ended the day after resuming'; END IF; n := n + 1;
  -- a weekly plan gets its days back, so its dates only move
  UPDATE mymeal.subscriptions SET status = 'paused', plan_kind = 'weekly', paused_from = mymeal.first_open_day() - 6, grace_until = null, period_ends_on = today - 4 WHERE id = s;
  PERFORM pg_temp.run_as('authenticated', cust, format('select mymeal.resume_subscription(%L)::text', s));
  SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
  IF x.status <> 'active' OR x.period_ends_on <> today + 2 OR x.grace_until IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SUB-15 a weekly plan resumed: % %', x.period_ends_on, x.grace_until; END IF; n := n + 1;

  -- ===== a week can be confirmed until the last day to pay, and not after =====
  UPDATE mymeal.subscriptions SET period_ends_on = today - 9 WHERE household_id = h AND status = 'cancelled';   -- their paid days would count too
  FOR k IN SELECT * FROM (VALUES (0, true), (-1, true), (-3, true), (-4, false)) v(ends, ok) LOOP
    UPDATE mymeal.subscriptions SET status = 'active', grace_until = null, period_ends_on = today + k.ends WHERE id = s;
    DELETE FROM mymeal.meal_plans WHERE household_id = h;
    INSERT INTO mymeal.meal_plans (household_id, start_date, end_date, status, engine_version, prompt_version) VALUES (h, today + 7, today + 13, 'validated', 'e', 'p') RETURNING id INTO pl;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
    BEGIN
      UPDATE mymeal.meal_plans SET status = 'confirmed', confirmed_at = now(), confirmed_by = cust WHERE id = pl; r := 'ok';
    EXCEPTION WHEN check_violation THEN GET STACKED DIAGNOSTICS r = PG_EXCEPTION_DETAIL;
    END;
    IF r <> (CASE WHEN k.ok THEN 'ok' ELSE 'plan_needed' END) THEN RAISE EXCEPTION 'FAIL AC-SUB-19 confirming, ending in %: %', k.ends, r; END IF; n := n + 1;
  END LOOP;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

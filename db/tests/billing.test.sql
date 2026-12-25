-- Spec 010 part B: AC-SUB-02, 03, 05, 08, 09, 10, 11, 12, 16, 17, 18, 19, 20, 21, 22 against the database. Needs migrations 0001..0027 (0026 grants, 0027 payment hardening).
-- One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;  c int;  t text;  r text;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
  pl1 uuid := gen_random_uuid();    pl2 uuid := gen_random_uuid();
  sub1 uuid;  sub2 uuid;  sub3 uuid;
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN res := SQLSTATE; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  END $f$;
  CREATE FUNCTION pg_temp.svc(p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SET LOCAL ROLE service_role;
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR ' || SQLSTATE;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true),(p2,h2,'Meera','self',true);
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 150000, true), ('monthly', 500000, false)
    ON CONFLICT (kind) DO UPDATE SET price_paise = EXCLUDED.price_paise, active = EXCLUDED.active;

  -- ===== AC-SUB-02, 03 trial =====
  t := pg_temp.as_user(cust2, format('select mymeal.start_trial(%L)', h1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-SUB-22 another household started a trial for this home (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.start_trial(%L)::text', h1));
  sub1 := r::uuid;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub1 AND status = 'active' AND is_trial AND plan_kind IS NULL AND trial_ends_on = today + 7;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-02 the trial was not set up (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.start_trial(%L)', h1));
  IF t <> '23505' THEN RAISE EXCEPTION 'FAIL AC-SUB-05 a second open subscription was allowed (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.cancel_subscription(%L)::text', sub1));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub1 AND status = 'cancelled' AND period_ends_on = today;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-18 a trial did not end at once (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.start_trial(%L)', h1));
  IF t <> '23505' THEN RAISE EXCEPTION 'FAIL AC-SUB-03 a second trial was allowed (%)', t; END IF;  n := n + 1;

  -- ===== AC-SUB-05, 08 checkout =====
  t := pg_temp.as_user(cust1, format('select * from mymeal.begin_checkout(%L, %L)', h1, 'monthly'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-01 a plan with no active price was sold (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select * from mymeal.begin_checkout(%L, %L)', h1, 'yearly'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-SUB-08 an unknown plan was accepted (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select amount_paise::text from mymeal.begin_checkout(%L, %L)', h1, 'weekly'));
  IF r <> '150000' THEN RAISE EXCEPTION 'FAIL AC-SUB-08 the amount did not come from plan_prices (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h1, 'weekly'));
  sub2 := r::uuid;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE household_id = h1 AND status IN ('pending_payment', 'active', 'paused');
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-05 two quick taps made two subscriptions (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('update mymeal.subscriptions set status = %L where id = %L', 'active', sub2));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a customer switched on their own plan (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.subscriptions (household_id, status, plan_kind) values (%L, %L, %L)', h2, 'pending_payment', 'daily'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-SUB-22 a customer inserted a subscription directly (%)', t; END IF;  n := n + 1;

  -- ===== AC-SUB-09, 10, 11, 12 the webhook =====
  t := pg_temp.as_user(cust1, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt1', sub2, 'captured', 'pay_1'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-SUB-09 a customer recorded a payment (%)', t; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 100, %L)', 'evt0', sub2, 'captured', 'pay_0'));
  IF r <> 'amount_mismatch' THEN RAISE EXCEPTION 'FAIL AC-SUB-08 a wrong amount switched the plan on (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'pending_payment';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a wrong amount activated the plan'; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L, %L)', 'evt1', sub2, 'captured', 'pay_1', 'UPI ending 9@upi'));
  IF r <> 'captured' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a captured payment was not recorded (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'active' AND period_ends_on = today + 7 AND payment_label = 'UPI ending 9@upi';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-11 the plan was not switched on for a week (%)', c; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt1', sub2, 'captured', 'pay_1'));
  IF r <> 'duplicate' THEN RAISE EXCEPTION 'FAIL AC-SUB-10 a replayed event was processed again (%)', r; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt2', sub2, 'captured', 'pay_1'));
  IF r <> 'duplicate_capture' THEN RAISE EXCEPTION 'FAIL AC-SUB-12 a second capture of the same payment was accepted (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.payments WHERE subscription_id = sub2 AND status = 'captured' AND gateway_ref = 'pay_1';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-10 expected one captured payment (%)', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.invoices i JOIN mymeal.payments p ON p.id = i.payment_id WHERE p.subscription_id = sub2 AND i.invoice_number ~ '^INV-[0-9]{4,}$';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-13 expected one numbered invoice (%)', c; END IF;  n := n + 1;
  UPDATE mymeal.subscriptions SET period_ends_on = today - 1 WHERE id = sub2;   -- the plan is due (0126)
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt3', sub2, 'failed', 'pay_3'));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND grace_until = today + 3 AND status = 'active';
  IF r <> 'failed' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a failed renewal did not start the grace period (% %)', r, c; END IF;  n := n + 1;

  t := pg_temp.as_user(cust1, format('select mymeal.pause_subscription(%L)', sub2));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a plan in its grace period was paused (%)', t; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt3b', sub2, 'failed', 'pay_3'));
  IF r <> 'ignored' THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a replayed failure was processed again (%)', r; END IF;  n := n + 1;
  UPDATE mymeal.subscriptions SET grace_until = NULL, period_ends_on = today + 7 WHERE id = sub2;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 100, %L)', 'evt4', sub2, 'captured', 'pay_4'));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND period_ends_on = today + 7;
  IF r <> 'amount_mismatch' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-08 a wrong-amount renewal extended the plan (% %)', r, c; END IF;  n := n + 1;
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 0, %L)', 'evt4b', sub2, 'captured', 'pay_4b'));
  IF r <> 'amount_mismatch' THEN RAISE EXCEPTION 'FAIL AC-SUB-08 a zero-amount capture was accepted (%)', r; END IF;  n := n + 1;

  -- ===== reading: only the owner sees these rows (AC-SUB-22) =====
  r := pg_temp.val_as(cust2, 'select (select count(*) from mymeal.subscriptions) || ''/'' || (select count(*) from mymeal.payments) || ''/'' || (select count(*) from mymeal.invoices)');
  IF r <> '0/0/0' THEN RAISE EXCEPTION 'FAIL AC-SUB-22 another household read billing rows (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.invoices');
  IF r <> '1' THEN RAISE EXCEPTION 'FAIL AC-SUB-14 the owner cannot read their invoice (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, 'select count(*) from mymeal.payment_events');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL a customer read gateway events (%)', t; END IF;  n := n + 1;

  r := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.plan_prices');
  IF r <> '1' THEN RAISE EXCEPTION 'FAIL AC-SUB-01 a customer could not read the active prices (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, 'select trial_days::text from mymeal.billing_settings');
  IF r <> '7' THEN RAISE EXCEPTION 'FAIL AC-SUB-02 a customer could not read the trial length (%)', r; END IF;  n := n + 1;

  -- ===== AC-SUB-16 pause and resume, AC-SUB-17 change plan =====
  PERFORM pg_temp.val_as(cust1, format('select mymeal.pause_subscription(%L)::text', sub2));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'paused' AND paused_from = mymeal.first_open_day();   -- the first day not cooked (0113)
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-16 pause did not take (%)', c; END IF;  n := n + 1;
  UPDATE mymeal.subscriptions SET paused_from = mymeal.first_open_day() - 3 WHERE id = sub2;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.resume_subscription(%L)::text', sub2));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'active' AND credit_days = 3 AND period_ends_on = today + 10;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-16 resume did not give back exactly the paused days (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.resume_subscription(%L)', sub2));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-16 resumed a plan that was not paused (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.change_plan(%L, %L)', sub2, 'monthly'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-01 changed to a plan with no price (%)', t; END IF;  n := n + 1;
  UPDATE mymeal.plan_prices SET active = true WHERE kind = 'monthly';
  PERFORM pg_temp.val_as(cust1, format('select mymeal.change_plan(%L, %L)::text', sub2, 'monthly'));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND next_plan_kind = 'monthly' AND plan_kind = 'weekly' AND period_ends_on = today + 10;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-17 the change did not wait for the next billing date (%)', c; END IF;  n := n + 1;

  -- ===== AC-SUB-18 cancel a paid plan: service continues to the end of the paid period =====
  PERFORM pg_temp.val_as(cust1, format('select mymeal.cancel_subscription(%L)::text', sub2));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'cancelled' AND period_ends_on = today + 10;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-18 a paid plan lost its paid days (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.cancel_subscription(%L)', sub2));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-18 cancelled twice (%)', t; END IF;  n := n + 1;

  -- ===== AC-SUB-11 expiry, AC-SUB-05 paying replaces a trial =====
  PERFORM pg_temp.val_as(cust2, format('select mymeal.start_trial(%L)::text', h2));
  r := pg_temp.val_as(cust2, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h2, 'weekly'));
  sub3 := r::uuid;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE household_id = h2 AND status IN ('pending_payment', 'active', 'paused');
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-05 paying did not replace the trial (%)', c; END IF;  n := n + 1;
  UPDATE mymeal.subscriptions SET created_at = now() - interval '2 days' WHERE id = sub3;
  r := pg_temp.svc('select mymeal.expire_subscriptions()::text');
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub3 AND status = 'expired';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a stale pending subscription did not expire (% %)', r, c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, 'select mymeal.expire_subscriptions()');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-SUB-09 a customer ran the expiry job (%)', t; END IF;  n := n + 1;

  -- a capture arriving after the plan was cancelled keeps the money on record but does not revive the plan
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt5', sub2, 'captured', 'pay_5'));
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub2 AND status = 'cancelled';
  IF r <> 'late_capture_review' OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a late capture revived a cancelled plan (% %)', r, c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.payments WHERE gateway_ref = 'pay_5' AND status = 'captured';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-12 the late payment was not kept on record (%)', c; END IF;  n := n + 1;
  -- a late capture for an expired checkout, while the household has started another plan, is also kept for review (no retry loop)
  r := pg_temp.val_as(cust2, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h2, 'weekly'));
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt6', sub3, 'captured', 'pay_6'));
  IF r <> 'late_capture_review' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 a capture on an expired checkout was not held for review (%)', r; END IF;  n := n + 1;
  -- a paid plan that lapsed with no event at all expires after the grace days
  sub3 := (SELECT id FROM mymeal.subscriptions WHERE household_id = h2 AND status = 'pending_payment');
  r := pg_temp.svc(format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'evt7', sub3, 'captured', 'pay_7'));
  IF r <> 'captured' THEN RAISE EXCEPTION 'FAIL AC-SUB-11 the retried checkout was not paid (%)', r; END IF;  n := n + 1;
  UPDATE mymeal.subscriptions SET period_ends_on = today - 10 WHERE id = sub3;
  PERFORM pg_temp.svc('select mymeal.expire_subscriptions()::text');
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE id = sub3 AND status = 'expired';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-20 a lapsed paid plan stayed active (%)', c; END IF;  n := n + 1;

  -- ===== AC-SUB-19 the confirm gate, in the database =====
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version) VALUES
    (pl1, h1, today, today + 6, 'validated', false, 'e1', 'p1'),
    (pl2, h2, today, today + 6, 'validated', false, 'e1', 'p1');
  UPDATE mymeal.billing_settings SET enforce_access = true;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE mymeal.meal_plans SET status = 'confirmed', confirmed_at = now(), confirmed_by = cust2 WHERE id = pl2;
    RAISE EXCEPTION 'FAIL AC-SUB-19 a household with no plan confirmed a week';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF; n := n + 1; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cust1, 'role', 'authenticated')::text, true);
  UPDATE mymeal.meal_plans SET status = 'confirmed', confirmed_at = now(), confirmed_by = cust1 WHERE id = pl1;   -- cancelled, but paid to today + 10
  SELECT count(*) INTO c FROM mymeal.meal_plans WHERE id = pl1 AND status = 'confirmed';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-SUB-19 a paid-up cancelled plan could not confirm its week'; END IF;  n := n + 1;
  UPDATE mymeal.billing_settings SET enforce_access = false;

  -- ===== AC-SUB-21 audit =====
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_household_id = h1
    AND action IN ('trial_started', 'subscription_cancelled', 'checkout_started', 'payment_captured', 'subscription_paused', 'subscription_resumed', 'plan_change_requested');
  IF c < 7 THEN RAISE EXCEPTION 'FAIL AC-SUB-21 billing changes were not all audited (%)', c; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

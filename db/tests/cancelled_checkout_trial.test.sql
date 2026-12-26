-- MYAI-062. Cancelling a checkout that was never paid gives the free trial back, as letting it lapse does (0070). Rolls back.
DO $t$
DECLARE d date := mymeal.india_today(); n int := 0; sub uuid; t text; cu uuid := gen_random_uuid(); h uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLERRM; END;
    RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
    RETURN coalesce(res, '');
  END $f$;
  INSERT INTO auth.users (id, email) VALUES (cu, cu || '@t.test');
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'Home');
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 100000, true) ON CONFLICT (kind) DO UPDATE SET price_paise = 100000, active = true;
  UPDATE mymeal.billing_settings SET enforce_access = true, trial_days = 7 WHERE true;
  PERFORM pg_temp.as_user(cu, format('select mymeal.start_trial(%L)::text', h));
  PERFORM pg_temp.as_user(cu, format('select subscription_id::text from mymeal.begin_checkout(%L, ''weekly'')', h));
  SELECT id INTO sub FROM mymeal.subscriptions WHERE household_id = h AND status = 'pending_payment';
  t := pg_temp.as_user(cu, format('select mymeal.cancel_subscription(%L)::text', sub));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL cancel: %', t; END IF; n := n + 1;
  IF NOT EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE household_id = h AND is_trial AND status = 'active' AND period_ends_on = d + 7) THEN
    RAISE EXCEPTION 'FAIL the trial was lost with the unpaid checkout'; END IF; n := n + 1;
  -- cancelling the trial itself still ends it
  PERFORM pg_temp.as_user(cu, format('select mymeal.cancel_subscription(%L)::text', (SELECT id FROM mymeal.subscriptions WHERE household_id = h AND is_trial)));
  IF EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE household_id = h AND status = 'active') THEN RAISE EXCEPTION 'FAIL a cancelled trial is still active'; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

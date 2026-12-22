-- Spec 010: an unfinished checkout does not take away the trial days that are left. Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE d date := mymeal.india_today(); bad text := ''; n int := 0; sub uuid;
  cu uuid := gen_random_uuid(); h uuid := gen_random_uuid();
  cu2 uuid := gen_random_uuid(); h2 uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN coalesce(res, '');
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cu, cu2]) x;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cu, 'MOCK home'), (h2, cu2, 'MOCK other');
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 100000, true)
    ON CONFLICT (kind) DO UPDATE SET price_paise = 100000, active = true;
  UPDATE mymeal.billing_settings SET enforce_access = true, trial_days = 7;

  PERFORM pg_temp.as_user(cu, format('select mymeal.start_trial(%L)::text', h));
  PERFORM pg_temp.as_user(cu, format('select subscription_id::text from mymeal.begin_checkout(%L, ''weekly'')', h));
  SELECT id INTO sub FROM mymeal.subscriptions WHERE household_id = h AND status = 'pending_payment';
  IF sub IS NOT NULL THEN n := n + 1; ELSE bad := bad || ' [no pending checkout]'; END IF;
  IF mymeal.meals_paid(h, d) AND mymeal.meals_paid(h, d + 7) AND NOT mymeal.meals_paid(h, d + 8) THEN n := n + 1; ELSE bad := bad || ' [trial days lost while unpaid]'; END IF;

  -- abandoned: the trial comes back
  UPDATE mymeal.subscriptions SET status = 'expired' WHERE id = sub;
  IF EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE household_id = h AND is_trial AND status = 'active' AND period_ends_on = d + 7)
    THEN n := n + 1; ELSE bad := bad || ' [trial not restored]'; END IF;

  -- a trial the customer cancelled stays cancelled, whatever they start later
  PERFORM pg_temp.as_user(cu2, format('select mymeal.start_trial(%L)::text', h2));
  PERFORM pg_temp.as_user(cu2, format('select mymeal.cancel_subscription(%L)::text', (SELECT id FROM mymeal.subscriptions WHERE household_id = h2)));
  PERFORM pg_temp.as_user(cu2, format('select subscription_id::text from mymeal.begin_checkout(%L, ''weekly'')', h2));
  IF NOT mymeal.meals_paid(h2, d) THEN n := n + 1; ELSE bad := bad || ' [cancelled trial revived]'; END IF;
  UPDATE mymeal.subscriptions SET status = 'expired' WHERE household_id = h2 AND status = 'pending_payment';
  IF NOT EXISTS (SELECT 1 FROM mymeal.subscriptions WHERE household_id = h2 AND status = 'active') THEN n := n + 1; ELSE bad := bad || ' [cancelled trial restored]'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED (% passed):%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

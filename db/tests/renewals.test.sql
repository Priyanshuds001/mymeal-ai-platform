-- 0109: renewing a paid plan (AC-SUB-25 to 28). Made-up data; the final RAISE rolls everything back. Supabase's block on "update without where" is on.
load 'safeupdate';
DO $t$
DECLARE
  n int := 0; r text; today date := mymeal.india_today(); cust uuid := gen_random_uuid(); other uuid := gen_random_uuid(); h uuid := gen_random_uuid(); s uuid := gen_random_uuid();
  x mymeal.subscriptions; k record; e int := 0; closes timestamptz;
BEGIN
  CREATE FUNCTION pg_temp.run_as(p_role text, p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
    EXECUTE format('set local role %I', p_role); EXECUTE p_sql INTO res; RESET ROLE; RETURN res;
  EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR ' || SQLSTATE;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT i, i || '@t.test' FROM unnest(ARRAY[cust, other]) i;
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','C'), (other,'customer','O') ON CONFLICT (id) DO UPDATE SET role = 'customer', active = true;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h, cust, 'MOCK');
  UPDATE mymeal.billing_settings SET grace_days = 3, enforce_access = true WHERE only_row;
  UPDATE mymeal.plan_prices SET active = false WHERE active;
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('daily', 25000, true), ('weekly', 150000, true), ('monthly', 500000, true)
    ON CONFLICT (kind) DO UPDATE SET price_paise = EXCLUDED.price_paise, active = true;
  INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, period_ends_on) VALUES (s, h, 'active', 'weekly', today + 4);

  -- ===== when: from 3 days before until the grace days run out =====
  FOR k IN SELECT * FROM (VALUES (4,'ERR 55000'), (3,'150000'), (0,'150000'), (-3,'150000'), (-4,'ERR 55000')) v(ends, want) LOOP
    UPDATE mymeal.subscriptions SET period_ends_on = today + k.ends WHERE id = s;
    r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h));
    IF r IS DISTINCT FROM k.want THEN RAISE EXCEPTION 'FAIL AC-SUB-25 ending in % days: %', k.ends, r; END IF; n := n + 1;
  END LOOP;
  -- the page is closed before the job at 9:00 on the day after the last grace day
  UPDATE mymeal.subscriptions SET period_ends_on = today - 3 WHERE id = s;
  r := pg_temp.run_as('authenticated', cust, format('select closes_at::text from mymeal.begin_renewal(%L)', h)); closes := r::timestamptz;
  IF closes < now() + interval '15 minutes' OR closes > greatest((today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata', now() + interval '20 minutes') THEN RAISE EXCEPTION 'FAIL AC-SUB-26 closes at %', closes; END IF; n := n + 1;
  -- who: only the owner, not while paused, not a trial, not without a price, never a visitor
  r := pg_temp.run_as('authenticated', other, format('select amount_paise::text from mymeal.begin_renewal(%L)', h)); IF r <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL another family: %', r; END IF; n := n + 1;
  r := pg_temp.run_as('anon', null, format('select amount_paise::text from mymeal.begin_renewal(%L)', h)); IF r <> 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a visitor: %', r; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'paused', paused_from = today WHERE id = s;
  r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h)); IF r <> 'ERR 55000' THEN RAISE EXCEPTION 'FAIL paused: %', r; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET status = 'active', paused_from = null, is_trial = true, plan_kind = null WHERE id = s;
  r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h)); IF r <> 'ERR P0002' THEN RAISE EXCEPTION 'FAIL a trial: %', r; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET is_trial = false, plan_kind = 'weekly' WHERE id = s;
  UPDATE mymeal.plan_prices SET active = false WHERE kind = 'weekly';
  r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h)); IF r <> 'ERR 23514' THEN RAISE EXCEPTION 'FAIL no price: %', r; END IF; n := n + 1;
  UPDATE mymeal.plan_prices SET active = true WHERE kind = 'weekly';

  -- ===== the new days follow the last paid day =====
  FOR k IN SELECT * FROM (VALUES ('weekly',3,150000,10), ('weekly',-3,150000,4), ('monthly',-2,500000,28), ('daily',1,25000,2), ('daily',-1,25000,0), ('daily',-3,25000,1)) v(kind, ends, price, want) LOOP
    e := e + 1;
    UPDATE mymeal.subscriptions SET plan_kind = k.kind, period_ends_on = today + k.ends, renewal_reminded = k.ends WHERE id = s;
    PERFORM pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h));
    r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, %s, %L)', 'r' || e, s, 'captured', k.price, 'rp' || e));
    SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
    IF r <> 'captured' OR x.period_ends_on <> today + k.want OR x.renewal_amount_paise IS NOT NULL OR x.renewal_reminded IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-SUB-27 % ending in %: % to %', k.kind, k.ends, r, x.period_ends_on - today; END IF; n := n + 1;
  END LOOP;

  -- ===== the agreed price and plan hold, and a change asked for later waits =====
  UPDATE mymeal.subscriptions SET plan_kind = 'weekly', next_plan_kind = 'monthly', period_ends_on = today + 2 WHERE id = s;
  r := pg_temp.run_as('authenticated', cust, format('select amount_paise::text from mymeal.begin_renewal(%L)', h));
  UPDATE mymeal.plan_prices SET price_paise = 600000 WHERE kind = 'monthly';
  PERFORM pg_temp.run_as('authenticated', cust, format('select mymeal.change_plan(%L, %L)::text', s, 'daily'));
  r := r || pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 999)', s, 'x'));
  IF r <> '500000ERR 23514' THEN RAISE EXCEPTION 'FAIL AC-SUB-26 agreed price or a page for another amount: %', r; END IF; n := n + 1;
  PERFORM pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 500000)', s, 'plink_r'));
  r := pg_temp.run_as('service_role', null, format('select link_id || waiting from mymeal.last_payment_page(%L)', h));
  IF r IS DISTINCT FROM 'plink_rtrue' THEN RAISE EXCEPTION 'FAIL the renewal page is not remembered: %', r; END IF; n := n + 1;
  -- ...also when they pause before paying
  PERFORM pg_temp.run_as('authenticated', cust, format('select mymeal.pause_subscription(%L)::text', s));
  r := pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 500000, %L)', 'm1', s, 'captured', 'mp1'));
  SELECT * INTO x FROM mymeal.subscriptions WHERE id = s;
  IF r <> 'captured' OR x.status <> 'paused' OR x.plan_kind <> 'monthly' OR x.next_plan_kind IS DISTINCT FROM 'daily' OR x.period_ends_on <> today + 32 THEN RAISE EXCEPTION 'FAIL AC-SUB-26 %: % % next % ends %', r, x.status, x.plan_kind, x.next_plan_kind, x.period_ends_on - today; END IF; n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select link_id || waiting from mymeal.last_payment_page(%L)', h));
  IF r IS DISTINCT FROM 'plink_rfalse' THEN RAISE EXCEPTION 'FAIL a paid page still waits: %', r; END IF; n := n + 1;

  -- ===== a failed early try never shortens the grace days =====
  UPDATE mymeal.subscriptions SET status = 'active', paused_from = null, plan_kind = 'weekly', next_plan_kind = null, period_ends_on = today + 3 WHERE id = s;
  PERFORM pg_temp.run_as('service_role', null, format('select mymeal.record_payment_event(%L, %L, %L, 150000, %L)', 'f1', s, 'failed', 'fp1'));
  UPDATE mymeal.subscriptions SET period_ends_on = period_ends_on - 6, grace_until = grace_until - 6 WHERE id = s;   -- six days later: the last grace day
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'active' OR NOT mymeal.meals_paid(h, today) OR mymeal.meals_paid(h, today + 1) THEN RAISE EXCEPTION 'FAIL AC-SUB-26 a failed try shortened the grace days'; END IF; n := n + 1;
  UPDATE mymeal.subscriptions SET period_ends_on = period_ends_on - 1, grace_until = grace_until - 1 WHERE id = s;
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'expired' THEN RAISE EXCEPTION 'FAIL AC-SUB-20 not ended after the grace days'; END IF; n := n + 1;

  -- ===== reminders, day by day, twice a day =====
  FOR k IN SELECT * FROM (VALUES ('weekly', '3 1 -1 -2 -3'), ('daily', '1 0 -1 -2 -3')) v(kind, want) LOOP
    UPDATE mymeal.subscriptions SET status = 'active', plan_kind = k.kind, renewal_reminded = null, grace_until = null WHERE id = s;
    r := '';
    FOR e IN REVERSE 4 .. -4 LOOP
      UPDATE mymeal.subscriptions SET period_ends_on = today + e WHERE id = s;
      DELETE FROM mymeal.notifications WHERE user_id = cust;
      PERFORM mymeal.daily_billing(); PERFORM mymeal.daily_billing();
      r := r || (SELECT repeat(e || ' ', count(*)::int) FROM mymeal.notifications WHERE user_id = cust AND message LIKE 'Your paid days%');
    END LOOP;
    IF btrim(r) <> k.want THEN RAISE EXCEPTION 'FAIL AC-SUB-28 % told on days: %', k.kind, r; END IF; n := n + 1;
  END LOOP;
  -- the words; and a longer pause starts the reminders again
  UPDATE mymeal.subscriptions SET status = 'active', plan_kind = 'weekly', renewal_reminded = 1, period_ends_on = today + 9 WHERE id = s;
  PERFORM mymeal.daily_billing();
  DELETE FROM mymeal.notifications WHERE user_id = cust;
  UPDATE mymeal.subscriptions SET period_ends_on = today + 3 WHERE id = s; PERFORM mymeal.daily_billing();
  UPDATE mymeal.subscriptions SET period_ends_on = today - 1 WHERE id = s; PERFORM mymeal.daily_billing();
  SELECT string_agg(message, '|' ORDER BY message) INTO r FROM mymeal.notifications WHERE user_id = cust;
  IF r IS DISTINCT FROM 'Your paid days end in 3 days. Renew to keep your meals coming.|Your paid days have ended. Renew by ' || to_char(today + 2, 'FMDD Mon') || ' to keep your meals coming.' THEN RAISE EXCEPTION 'FAIL AC-SUB-28 words: %', r; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

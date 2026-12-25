-- 0106: the daily billing job (AC-SUB-06, 11, 19, 20). Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; today date := mymeal.india_today(); r record; k text;
  own uuid; h uuid; s uuid; ck uuid := gen_random_uuid(); ids jsonb := '{}';
BEGIN
  UPDATE mymeal.plan_prices SET active = false;
  UPDATE mymeal.billing_settings SET grace_days = 3;
  INSERT INTO auth.users (id, email) VALUES (ck, ck || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (ck,'cook','CK') ON CONFLICT (id) DO UPDATE SET role = 'cook', active = true;
  INSERT INTO mymeal.cook_profiles (user_id, verification_status) VALUES (ck,'approved') ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved';
  FOR r IN SELECT * FROM (VALUES
      ('trial 5 left','active',true,5,NULL::int), ('trial 3 left','active',true,3,NULL), ('trial 2 left','active',true,2,NULL), ('trial 1 left','active',true,1,NULL),
      ('trial last day','active',true,0,NULL), ('trial over','active',true,-1,NULL), ('paused trial over','paused',true,-1,NULL), ('trial cancelled','cancelled',true,1,NULL),
      ('paid running','active',false,2,NULL), ('paid in grace','active',false,-3,NULL), ('paid lapsed','active',false,-4,NULL),
      ('failed in grace','active',false,-9,0), ('failed grace over','active',false,-4,-1), ('paid paused','paused',false,-20,NULL),
      ('checkout new','pending_payment',false,NULL,NULL), ('checkout old','pending_payment',false,NULL,NULL), ('checkout old paid','pending_payment',false,NULL,NULL)
    ) x(name, status, trial, ends, grace) LOOP
    own := gen_random_uuid(); h := gen_random_uuid(); s := gen_random_uuid();
    INSERT INTO auth.users (id, email) VALUES (own, own || '@t.test');
    INSERT INTO mymeal.users (id, role, full_name) VALUES (own,'customer','C') ON CONFLICT (id) DO UPDATE SET role = 'customer', active = true;
    INSERT INTO mymeal.households (id, owner_id, name) VALUES (h,own,'MOCK ' || r.name);
    INSERT INTO mymeal.subscriptions (id, household_id, status, plan_kind, is_trial, trial_ends_on, period_ends_on, grace_until, paused_from, created_at)
      VALUES (s,h,r.status,CASE WHEN NOT r.trial THEN 'weekly' END,r.trial,CASE WHEN r.trial THEN today + r.ends END,today + r.ends,today + r.grace,
              CASE WHEN r.status = 'paused' THEN today - 2 END, now() - CASE WHEN r.name = 'checkout new' THEN interval '1 hour' ELSE interval '30 hours' END);
    INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date, meals, visit_start, visit_end)
      VALUES (h,ck,CASE WHEN r.status = 'paused' THEN 'paused' ELSE 'active' END,today - 5,'{lunch}','11:00','12:00');
    IF r.name = 'checkout old paid' THEN INSERT INTO mymeal.payments (subscription_id, amount_paise, status, gateway_ref) VALUES (s,100,'captured','ref-' || s); END IF;
    ids := ids || jsonb_build_object(r.name, jsonb_build_array(s, own, h));
  END LOOP;

  -- ===== only the server may run it =====
  FOREACH k IN ARRAY ARRAY['daily_billing','end_finished_plans','remind_trials','plans_on_sale'] LOOP
    IF has_function_privilege('authenticated', 'mymeal.' || k || '()', 'execute') OR has_function_privilege('anon', 'mymeal.' || k || '()', 'execute') THEN RAISE EXCEPTION 'FAIL a customer can run %', k; END IF; n := n + 1;
  END LOOP;

  -- ===== with no plan on sale, trials are left alone; the rest still ends =====
  j := mymeal.daily_billing();
  SELECT string_agg(e.key, ', ' ORDER BY e.key) INTO t FROM jsonb_each(ids) e JOIN mymeal.subscriptions x ON x.id = (e.value ->> 0)::uuid WHERE x.status = 'expired';
  IF t IS DISTINCT FROM 'checkout old, failed grace over, paid lapsed' THEN RAISE EXCEPTION 'FAIL AC-SUB-11, 20 with no price, ended: %', t; END IF; n := n + 1;
  IF (j ->> 'reminded')::int <> 0 OR EXISTS (SELECT 1 FROM mymeal.notifications WHERE message LIKE 'Your free trial%' AND user_id IN (SELECT (e.value ->> 1)::uuid FROM jsonb_each(ids) e)) THEN RAISE EXCEPTION 'FAIL AC-SUB-06 told to choose a plan that has no price (%)', j; END IF; n := n + 1;

  -- ===== with a plan on sale =====
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 150000, true) ON CONFLICT (kind) DO UPDATE SET price_paise = 150000, active = true;
  j := mymeal.daily_billing();
  SELECT string_agg(e.key, ', ' ORDER BY e.key) INTO t FROM jsonb_each(ids) e JOIN mymeal.subscriptions x ON x.id = (e.value ->> 0)::uuid WHERE x.status = 'expired';
  IF t IS DISTINCT FROM 'checkout old, failed grace over, paid lapsed, paused trial over, trial over' THEN RAISE EXCEPTION 'FAIL AC-SUB-06, 19 ended: %', t; END IF; n := n + 1;
  -- each family gets the right words once, and a run on the same day repeats nothing
  PERFORM mymeal.daily_billing();
  FOR r IN SELECT e.key AS name, (SELECT string_agg(x.message || ' [' || x.kind || ' ' || x.target || ']', ' | ' ORDER BY x.message) FROM mymeal.notifications x WHERE x.user_id = (e.value ->> 1)::uuid AND x.target = 'subscription') AS msg FROM jsonb_each(ids) e LOOP
    t := CASE r.name WHEN 'trial 3 left' THEN 'Your free trial ends in 3 days. Choose a plan to keep your meals coming.' WHEN 'trial 2 left' THEN 'Your free trial ends in 2 days. Choose a plan to keep your meals coming.'
      WHEN 'trial 1 left' THEN 'Your free trial ends tomorrow. Choose a plan to keep your meals coming.' WHEN 'trial last day' THEN 'Your free trial ends today. Choose a plan to keep your meals coming.'
      WHEN 'trial over' THEN 'Your free trial has ended. Choose a plan to keep your meals coming.' WHEN 'paused trial over' THEN 'Your free trial has ended. Choose a plan to keep your meals coming.'
      WHEN 'paid running' THEN 'Your paid days end in 2 days. Renew to keep your meals coming.' WHEN 'paid in grace' THEN 'Your paid days have ended. Renew by ' || to_char(today, 'FMDD Mon') || ' to keep your meals coming.'
      WHEN 'failed in grace' THEN 'Your paid days have ended. Renew by ' || to_char(today, 'FMDD Mon') || ' to keep your meals coming.' WHEN 'paid lapsed' THEN 'Your plan has ended. Choose a plan to start again.' WHEN 'failed grace over' THEN 'Your plan has ended. Choose a plan to start again.' END || ' [payment subscription]';
    IF r.msg IS DISTINCT FROM t THEN RAISE EXCEPTION 'FAIL AC-SUB-06 %: told "%"', r.name, r.msg; END IF; n := n + 1;
  END LOOP;

  -- ===== day by day: 3 days, nothing at 2, tomorrow, nothing more on the last day, then ended =====
  s := (ids -> 'trial 5 left' ->> 0)::uuid; own := (ids -> 'trial 5 left' ->> 1)::uuid;
  FOR c IN REVERSE 4 .. -1 LOOP
    UPDATE mymeal.subscriptions SET trial_ends_on = today + c, period_ends_on = today + c WHERE id = s;
    PERFORM mymeal.daily_billing();
    SELECT count(*)::text INTO t FROM mymeal.notifications WHERE user_id = own AND message LIKE 'Your free trial%';
    IF t <> (CASE c WHEN 4 THEN '0' WHEN 3 THEN '1' WHEN 2 THEN '1' WHEN 1 THEN '2' WHEN 0 THEN '2' ELSE '3' END) THEN RAISE EXCEPTION 'FAIL AC-SUB-06 with % days left there are % notices', c, t; END IF; n := n + 1;
  END LOOP;

  -- ===== bookings: a trial that ends while paused gives the cook back; the others are not touched here =====
  SELECT string_agg(e.key || ' ' || a.status, ', ' ORDER BY e.key) INTO t FROM jsonb_each(ids) e JOIN mymeal.assignments a ON a.household_id = (e.value ->> 2)::uuid
    WHERE e.key IN ('paused trial over','trial over','paid paused','paid running');
  IF t <> 'paid paused paused, paid running active, paused trial over cancelled, trial over active' THEN RAISE EXCEPTION 'FAIL bookings are %', t; END IF; n := n + 1;

  -- ===== AC-SUB-21: every end is in the audit log, once, as the system =====
  SELECT string_agg(l.reason, ', ' ORDER BY l.reason) INTO t FROM mymeal.audit_log l WHERE l.action = 'subscription_expired' AND l.actor_kind = 'system' AND l.subject_household_id IN (SELECT (e.value ->> 2)::uuid FROM jsonb_each(ids) e);
  IF t <> 'checkout not paid, not renewed, not renewed, trial over, trial over, trial over' THEN RAISE EXCEPTION 'FAIL AC-SUB-21 audit: %', t; END IF; n := n + 1;

  -- ===== a trial set aside for an unpaid checkout comes back, and is reminded in the same run =====
  s := (ids -> 'trial cancelled' ->> 0)::uuid;
  UPDATE mymeal.subscriptions SET set_aside_for_checkout = true WHERE id = s;
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, created_at) VALUES ((ids -> 'trial cancelled' ->> 2)::uuid, 'pending_payment', 'weekly', now() - interval '30 hours');
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'active' OR NOT EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = (ids -> 'trial cancelled' ->> 1)::uuid AND message LIKE 'Your free trial ends tomorrow%') THEN
    RAISE EXCEPTION 'FAIL AC-SUB-06 a trial that came back was not reminded'; END IF; n := n + 1;

  -- ===== review fixes. A paid plan whose earlier failed try is reported late keeps every paid day =====
  UPDATE mymeal.billing_settings SET enforce_access = true;
  s := (ids -> 'paid running' ->> 0)::uuid; h := (ids -> 'paid running' ->> 2)::uuid;
  UPDATE mymeal.subscriptions SET period_ends_on = today + 26, grace_until = today - 1 WHERE id = s;
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'active' THEN RAISE EXCEPTION 'FAIL a paid plan was ended'; END IF; n := n + 1;
  IF NOT mymeal.meals_paid(h, today + 29) OR mymeal.meals_paid(h, today + 30) THEN RAISE EXCEPTION 'FAIL paid days and grace days are not counted to the last one'; END IF; n := n + 1;
  -- a plan that has ended no longer asks to be paid by a past date
  IF (SELECT grace_until FROM mymeal.subscriptions WHERE id = (ids -> 'failed grace over' ->> 0)::uuid) IS NOT NULL THEN RAISE EXCEPTION 'FAIL an ended plan keeps its pay-by date'; END IF; n := n + 1;

  -- ===== trying to pay again restarts the 24 hours, and the payment then starts the plan =====
  s := (ids -> 'checkout new' ->> 0)::uuid; own := (ids -> 'checkout new' ->> 1)::uuid; h := (ids -> 'checkout new' ->> 2)::uuid;
  UPDATE mymeal.subscriptions SET created_at = now() - interval '25 hours' WHERE id = s;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own, 'role', 'authenticated')::text, true);
  PERFORM mymeal.begin_checkout(h, 'weekly');
  PERFORM mymeal.daily_billing();
  IF (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'pending_payment' THEN RAISE EXCEPTION 'FAIL checkout ended while paying'; END IF; n := n + 1;
  SET LOCAL ROLE service_role; t := mymeal.record_payment_event('evt-again', s, 'captured', 150000, 'pay-again'); RESET ROLE;
  IF t <> 'captured' OR (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'active' THEN RAISE EXCEPTION 'FAIL paid but no plan: %', t; END IF; n := n + 1;

  -- ===== a trial that runs out during an open checkout: told once. An old trial is not announced again by a later checkout =====
  own := (ids -> 'trial 2 left' ->> 1)::uuid; h := (ids -> 'trial 2 left' ->> 2)::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own, 'role', 'authenticated')::text, true);
  SELECT subscription_id INTO s FROM mymeal.begin_checkout(h, 'weekly');
  UPDATE mymeal.subscriptions SET trial_ends_on = today - 1, period_ends_on = today - 2 WHERE household_id = h AND is_trial;
  UPDATE mymeal.subscriptions SET created_at = now() - interval '2 days' WHERE id = s;
  PERFORM mymeal.daily_billing(); PERFORM mymeal.daily_billing();
  SELECT subscription_id INTO s FROM mymeal.begin_checkout(h, 'weekly');
  UPDATE mymeal.subscriptions SET created_at = now() - interval '25 hours' WHERE id = s;
  PERFORM mymeal.daily_billing();
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = own AND message LIKE 'Your free trial has ended%';
  IF c <> 1 OR (SELECT status FROM mymeal.subscriptions WHERE id = s) <> 'expired' THEN RAISE EXCEPTION 'FAIL trial over during checkout: told % times', c; END IF; n := n + 1;

  -- ===== one home that fails does not stop the others =====
  CREATE FUNCTION pg_temp.boom() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN IF NEW.payment_label = 'boom' AND NEW.status = 'expired' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $f$;
  CREATE TRIGGER boom BEFORE UPDATE ON mymeal.subscriptions FOR EACH ROW EXECUTE FUNCTION pg_temp.boom();
  UPDATE mymeal.subscriptions SET period_ends_on = today - 10, grace_until = NULL, payment_label = 'boom' WHERE id = (ids -> 'paid running' ->> 0)::uuid;
  UPDATE mymeal.subscriptions SET period_ends_on = today - 10 WHERE id = (ids -> 'paid in grace' ->> 0)::uuid;
  SET LOCAL client_min_messages = error;
  j := mymeal.daily_billing();
  IF (j ->> 'ended')::int <> 1 OR (SELECT status FROM mymeal.subscriptions WHERE id = (ids -> 'paid in grace' ->> 0)::uuid) <> 'expired' OR (SELECT status FROM mymeal.subscriptions WHERE id = (ids -> 'paid running' ->> 0)::uuid) <> 'active' THEN
    RAISE EXCEPTION 'FAIL one home stopped the others (%)', j; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

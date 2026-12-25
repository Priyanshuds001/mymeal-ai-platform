-- AC-SUB-12: the server remembers the payment page it opened last. Needs migration 0108. Supabase's block on "update without where" is on.
load 'safeupdate';
DO $t$
DECLARE
  n int := 0;  c int;  r text;  f text;
  cust uuid := gen_random_uuid();  h uuid := gen_random_uuid();  sub uuid;  sub2 uuid;
BEGIN
  CREATE FUNCTION pg_temp.run_as(p_role text, p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
    EXECUTE format('set local role %I', p_role);
    EXECUTE p_sql INTO res;
    RESET ROLE;
    RETURN res;
  EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN 'ERR ' || SQLSTATE;
  END $f$;
  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust, 'customer', 'Cust') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cust, 'Kulkarni', 'Baner');
  INSERT INTO mymeal.plan_prices (kind, price_paise, active) VALUES ('weekly', 150000, true)
    ON CONFLICT (kind) DO UPDATE SET price_paise = EXCLUDED.price_paise, active = EXCLUDED.active;
  sub := pg_temp.run_as('authenticated', cust, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h, 'weekly'))::uuid;

  -- nothing at first, then the newest page, and the replaced one is handed back
  r := pg_temp.run_as('service_role', null, format('select link_id from mymeal.last_payment_page(%L)', h));
  IF r IS NOT NULL THEN RAISE EXCEPTION 'FAIL a page was known before one was opened (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 150000)', sub, 'plink_1'));
  IF r IS NOT NULL THEN RAISE EXCEPTION 'FAIL the first page replaced something (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 150000)', sub, 'plink_2'));
  IF r IS DISTINCT FROM 'plink_1' THEN RAISE EXCEPTION 'FAIL the older page was not handed back (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select link_id || waiting from mymeal.last_payment_page(%L)', h));
  IF r IS DISTINCT FROM 'plink_2true' THEN RAISE EXCEPTION 'FAIL the newest page is not the one kept (%)', r; END IF;  n := n + 1;

  r := pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 999)', sub, 'plink_x'));
  IF r IS DISTINCT FROM 'ERR 23514' THEN RAISE EXCEPTION 'FAIL a page for another amount was kept (%)', r; END IF;  n := n + 1;

  -- customers and visitors cannot see it or use it
  FOREACH f IN ARRAY ARRAY['select link_id from mymeal.payment_pages', format('select link_id from mymeal.last_payment_page(%L)', h), format('select mymeal.save_payment_page(%L, %L, 150000)', sub, 'x')] LOOP
    r := pg_temp.run_as('authenticated', cust, f);
    IF r IS DISTINCT FROM 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a customer could run: % (%)', f, r; END IF;  n := n + 1;
    r := pg_temp.run_as('anon', null, f);
    IF r IS DISTINCT FROM 'ERR 42501' THEN RAISE EXCEPTION 'FAIL a visitor could run: % (%)', f, r; END IF;  n := n + 1;
  END LOOP;

  -- a checkout that ended takes no new page, but its last page is still known, so the next checkout can close it
  PERFORM pg_temp.run_as('authenticated', cust, format('select mymeal.cancel_subscription(%L)::text', sub));
  r := pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 150000)', sub, 'plink_3'));
  IF r IS DISTINCT FROM 'ERR 23514' THEN RAISE EXCEPTION 'FAIL a page was opened for a cancelled checkout (%)', r; END IF;  n := n + 1;
  r := pg_temp.run_as('service_role', null, format('select link_id || waiting from mymeal.last_payment_page(%L)', h));
  IF r IS DISTINCT FROM 'plink_2false' THEN RAISE EXCEPTION 'FAIL the cancelled checkout''s page was forgotten (%)', r; END IF;  n := n + 1;
  sub2 := pg_temp.run_as('authenticated', cust, format('select subscription_id::text from mymeal.begin_checkout(%L, %L)', h, 'weekly'))::uuid;
  r := pg_temp.run_as('service_role', null, format('select mymeal.save_payment_page(%L, %L, 150000)', sub2, 'plink_4'));
  IF sub2 = sub OR r IS DISTINCT FROM 'plink_2' THEN RAISE EXCEPTION 'FAIL the next checkout did not replace the old page (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.payment_pages WHERE household_id = h;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL a home has % open pages', c; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

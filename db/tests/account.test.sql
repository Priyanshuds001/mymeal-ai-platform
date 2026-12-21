-- Spec 013 part A: AC-ACC-09 (one open change request), AC-ACC-10 (my_cook shows only an accepted cook), AC-ACC-13 (notice kinds are a fixed list).
-- Needs migrations 0001..0020. One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;
  t text;
  r text;
  c int;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();  ck1 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();     a1 uuid := gen_random_uuid();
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

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2, ck1]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),(ck1,'cook',NULL,'Sunita')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, documents, background_recorded) VALUES (ck1,'Baner','approved','[]',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');

  -- ===== AC-ACC-09 one open request per household =====
  t := pg_temp.as_user(cust1, format('insert into mymeal.change_requests (household_id, requested_by, reason) values (%L, %L, %L)', h1, cust1, 'I would like a different cook'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 the first request was refused (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.change_requests (household_id, requested_by, reason) values (%L, %L, %L)', h1, cust1, 'A second request while one is open'));
  IF t <> '23505' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 a second open request was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.change_requests (household_id, requested_by, reason) values (%L, %L, %L)', h2, cust1, 'For someone else''s home'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 a request was made for another household (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('insert into mymeal.change_requests (household_id, requested_by, reason) values (%L, %L, %L)', h2, cust2, 'The other home can ask on its own'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 another household was blocked by the first (%)', t; END IF;  n := n + 1;
  UPDATE mymeal.change_requests SET status = 'declined' WHERE household_id = h1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.change_requests (household_id, requested_by, reason) values (%L, %L, %L)', h1, cust1, 'Asking again after a decision'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 a new request after a decision was refused (%)', t; END IF;  n := n + 1;

  -- ===== AC-ACC-10 my_cook shows the cook only once accepted, and only to that household =====
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (a1, h1, ck1, 'requested', today, '{lunch}', '12:00', '13:00');
  r := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.my_cook()');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-ACC-10 a requested (not accepted) cook was shown (%)', r; END IF;  n := n + 1;
  UPDATE mymeal.assignments SET status = 'accepted' WHERE id = a1;
  r := pg_temp.val_as(cust1, 'select cook_name from mymeal.my_cook()');
  IF r <> 'Sunita' THEN RAISE EXCEPTION 'FAIL AC-ACC-10 the accepted cook was not shown (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust2, 'select count(*)::text from mymeal.my_cook()');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-ACC-10 another household saw this cook (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, 'select phone from mymeal.my_cook()');
  IF t = 'ok' THEN RAISE EXCEPTION 'FAIL AC-ACC-10 my_cook exposes a phone column'; END IF;  n := n + 1;

  -- ===== AC-ACC-13 a notice's kind and target come from a fixed list =====
  INSERT INTO mymeal.notifications (user_id, message, kind, target) VALUES (cust1, 'Sunita will be cooking for you', 'cook', 'my_plan');
  n := n + 1;
  BEGIN
    INSERT INTO mymeal.notifications (user_id, message, kind, target) VALUES (cust1, 'Bad link', 'cook', 'https://example.com');
    RAISE EXCEPTION 'FAIL AC-ACC-13 a free link was accepted as a target';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;
  BEGIN
    INSERT INTO mymeal.notifications (user_id, message, kind, target) VALUES (cust1, 'Bad kind', 'spam', 'plan');
    RAISE EXCEPTION 'FAIL AC-ACC-13 an unknown kind was accepted';
  EXCEPTION WHEN check_violation THEN n := n + 1; END;

  -- ===== 0020: a customer may only mark a notice read, and only open a request =====
  INSERT INTO mymeal.notifications (user_id, message) VALUES (cust1, 'Sunita will be cooking for you.');
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cust1 AND kind = 'cook' AND target = 'my_plan' AND message LIKE '%.';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-13 the cook-accepted notice got no kind and target'; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('update mymeal.notifications set target = %L where user_id = %L', 'plan', cust1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-13 a customer changed a notice target (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('update mymeal.notifications set message = %L where user_id = %L', 'forged', cust1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-13 a customer rewrote a notice (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('update mymeal.notifications set read_at = now() where user_id = %L', cust1));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ACC-12 a customer could not mark a notice read (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('insert into mymeal.change_requests (household_id, requested_by, reason, status) values (%L, %L, %L, %L)', h2, cust2, 'Pre-approved by me', 'approved'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-09 a customer inserted a decided request (%)', t; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

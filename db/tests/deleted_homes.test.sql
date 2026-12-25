-- Spec 007 AC-ADM-38: a home that staff deleted stops looking active. Needs migrations 0001..0102.
-- One DO block. A failed check raises "FAIL ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;
  today date := mymeal.india_today();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid(); ck uuid := gen_random_uuid();
  gone uuid := gen_random_uuid(); fresh uuid := gen_random_uuid(); ended uuid := gen_random_uuid();
  t text;
  v jsonb;
  give text := 'select mymeal.assign_home(%L, ''[{"meal":"lunch","visitStart":"11:00","visitEnd":"12:00"}]'', %L, null, %L)';
BEGIN
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $f$
  DECLARE r jsonb;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO r;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.waiting(p_uid uuid, p_home uuid) RETURNS boolean LANGUAGE sql AS
    $f$ select exists (select 1 from jsonb_array_elements(pg_temp.val_as(p_uid, 'select mymeal.admin_homes()')) h where h ->> 'id' = p_home::text) $f$;
  CREATE FUNCTION pg_temp.marked(p_uid uuid, p_home uuid) RETURNS boolean LANGUAGE sql AS
    $f$ select (h ->> 'deleted')::boolean from jsonb_array_elements(pg_temp.val_as(p_uid, 'select mymeal.admin_customers()')) h where h ->> 'householdId' = p_home::text $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[c1,c2,c3,ops,ck]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (c1,'customer',NULL,'C1'),(c2,'customer',NULL,'C2'),(c3,'customer',NULL,'C3'),(ops,'admin','operations','Ops'),(ck,'cook',NULL,'Cook')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, background_recorded) VALUES (ck,'Baner','approved',true)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = 'approved', background_recorded = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (gone,c1,'Gone','Baner'),(fresh,c2,'Fresh','Baner'),(ended,c3,'Ended','Baner');
  INSERT INTO mymeal.health_profiles (household_id, name, is_account_holder) VALUES (gone,'A',true),(fresh,'B',true),(ended,'C',true);
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind) VALUES (ended, 'active', 'weekly');

  -- "gone" never had a subscription, so nothing but the deletion says that it ended
  IF NOT pg_temp.waiting(ops, gone) OR pg_temp.marked(ops, gone) IS DISTINCT FROM false THEN RAISE 'FAIL a new home is not listed as usual'; END IF; n := n + 1;
  PERFORM pg_temp.as_user(ops, format('select mymeal.delete_home(%L, %L)', gone, 'Moved'));
  PERFORM pg_temp.as_user(ops, format('select mymeal.delete_home(%L, %L)', ended, 'Moved'));
  IF pg_temp.waiting(ops, gone) THEN RAISE 'FAIL a deleted home still waits for a cook'; END IF; n := n + 1;
  IF pg_temp.waiting(ops, ended) THEN RAISE 'FAIL a deleted home with an old subscription waits for a cook'; END IF; n := n + 1;
  IF NOT pg_temp.waiting(ops, fresh) THEN RAISE 'FAIL a home that was not deleted disappeared'; END IF; n := n + 1;
  IF pg_temp.marked(ops, gone) IS DISTINCT FROM true OR pg_temp.marked(ops, ended) IS DISTINCT FROM true OR pg_temp.marked(ops, fresh) IS DISTINCT FROM false THEN RAISE 'FAIL the customer list does not say which homes were deleted'; END IF; n := n + 1;
  v := pg_temp.val_as(ops, format('select mymeal.admin_home(%L)', gone));
  IF (v ->> 'deleted')::boolean IS DISTINCT FROM true THEN RAISE 'FAIL the home page does not say it was deleted'; END IF; n := n + 1;

  -- a page left open cannot send a cook there
  t := pg_temp.as_user(ops, format(give, gone, today + 1, ck));
  IF t NOT LIKE '23514 this home was deleted%' THEN RAISE 'FAIL a cook was given to a deleted home (%)', t; END IF; n := n + 1;
  IF EXISTS (SELECT 1 FROM mymeal.assignments WHERE household_id = gone) THEN RAISE 'FAIL a refused booking was kept'; END IF; n := n + 1;
  t := pg_temp.as_user(ops, format(give, fresh, today + 1, ck));
  IF t <> 'ok' THEN RAISE 'FAIL a normal home cannot get a cook (%)', t; END IF; n := n + 1;

  -- the customer comes back
  INSERT INTO mymeal.subscriptions (household_id, status, plan_kind, created_at) VALUES (gone, 'pending_payment', 'weekly', now() + interval '1 day');
  IF NOT pg_temp.waiting(ops, gone) OR pg_temp.marked(ops, gone) THEN RAISE 'FAIL a home that started again still counts as deleted'; END IF; n := n + 1;
  t := pg_temp.as_user(ops, format(give, gone, today + 2, ck));
  IF t LIKE '%deleted%' THEN RAISE 'FAIL a home that started again cannot get a cook (%)', t; END IF; n := n + 1;
  -- and later lets the plan run out: that is an ended plan, not a deleted home
  UPDATE mymeal.subscriptions SET status = 'expired' WHERE household_id = gone;
  IF pg_temp.marked(ops, gone) THEN RAISE 'FAIL an old deletion still marks a home that came back'; END IF; n := n + 1;

  IF has_function_privilege('authenticated', 'mymeal.home_stays_deleted(uuid)', 'execute') THEN RAISE 'FAIL anyone may ask which homes were deleted'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

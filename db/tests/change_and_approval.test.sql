-- An approved cook change marks the home for a new cook; approving an application makes no account.
-- Made-up data; the final RAISE rolls everything back.
DO $t$
DECLARE
  n int := 0; bad text := ''; t text; d date := mymeal.india_today(); q uuid;
  boss uuid := gen_random_uuid(); ck uuid := gen_random_uuid(); cu uuid := gen_random_uuid(); ap uuid := gen_random_uuid();
  h uuid := gen_random_uuid(); a uuid := gen_random_uuid();
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'none'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[boss, ck, cu, ap]) x;
  UPDATE mymeal.users SET role = 'admin', admin_role = 'super_admin', active = true WHERE id = boss;
  UPDATE mymeal.users SET role = 'cook', active = true WHERE id = ck;
  UPDATE mymeal.users SET role = 'customer', active = true WHERE id IN (cu, ap);
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status) VALUES (ck, 'MOCK area', 'approved'), (ap, 'MOCK area', 'background_check');
  UPDATE mymeal.cook_profiles SET background_recorded = true WHERE user_id = ap;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h, cu, 'MOCK home', 'MOCK area');
  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (a, h, ck, 'accepted', d, ARRAY['lunch'], '11:00', '12:00');
  INSERT INTO mymeal.change_requests (household_id, requested_by, reason) VALUES (h, cu, 'MOCK: closer to my area') RETURNING id INTO q;

  t := pg_temp.run(boss, format('select mymeal.decide_change_request(%L, true, %L)::text', q, 'MOCK yes'));
  IF (SELECT needs_replacement AND status = 'accepted' FROM mymeal.assignments WHERE id = a) THEN n := n + 1; ELSE bad := bad || ' [not marked ' || t || ']'; END IF;
  t := pg_temp.run(boss, 'select mymeal.admin_queue()->>''needNewCook''');
  IF t LIKE '%' || a::text || '%' THEN n := n + 1; ELSE bad := bad || ' [queue ' || t || ']'; END IF;
  IF EXISTS (SELECT 1 FROM mymeal.notifications WHERE user_id = cu AND message LIKE '%We are finding you a new cook%') THEN n := n + 1; ELSE bad := bad || ' [customer not told]'; END IF;

  -- putting a suspended cook back must not undo what the customer asked for
  t := pg_temp.run(boss, format('select mymeal.suspend_cook(%L, %L)::text', ck, 'MOCK'));
  t := pg_temp.run(boss, format('select mymeal.reinstate_cook(%L, %L)::text', ck, 'MOCK'));
  IF (SELECT needs_replacement FROM mymeal.assignments WHERE id = a) THEN n := n + 1; ELSE bad := bad || ' [request undone ' || t || ']'; END IF;

  -- approving an application does not make the account: that is promote_cook_applicant, super admin only
  t := pg_temp.run(boss, format('select mymeal.review_cook(%L, %L)::text', ap, 'approved'));
  IF (SELECT role = 'customer' FROM mymeal.users WHERE id = ap)
     AND (SELECT verification_status = 'approved' FROM mymeal.cook_profiles WHERE user_id = ap) THEN n := n + 1; ELSE bad := bad || ' [approval made an account ' || t || ']'; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'FAILED after % passes:%', n, bad; END IF;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

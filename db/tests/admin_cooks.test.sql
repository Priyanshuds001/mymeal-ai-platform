-- Spec 007 part A: AC-ADM-01..07, 10, 12..16, 19..21 against the database. Needs migrations 0001..0013.
-- One DO block. A failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
-- Roles are simulated with a fake JWT (request.jwt.claims) plus SET LOCAL ROLE, as in auth.test.sql and rls.test.sql.
DO $t$
DECLARE
  n int := 0;
  c int;
  t text;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  ops uuid := gen_random_uuid();    support uuid := gen_random_uuid();   boss uuid := gen_random_uuid();   ai uuid := gen_random_uuid();
  ckA uuid := gen_random_uuid();    ckB uuid := gen_random_uuid();       ckC uuid := gen_random_uuid();   ckD uuid := gen_random_uuid();
  ckP uuid := gen_random_uuid();    ckQ uuid := gen_random_uuid();       ckU uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid();     a2 uuid := gen_random_uuid();        a3 uuid := gen_random_uuid();
BEGIN
  -- helpers that run one statement as a signed-in person; as_user returns "ok" or the error code
  CREATE FUNCTION pg_temp.as_user(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text := 'ok';
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN r := SQLSTATE; END;
    RESET ROLE;
    RETURN r;
  END $f$;
  CREATE FUNCTION pg_temp.val_as(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE r text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    EXECUTE p_sql INTO r;
    RESET ROLE;
    RETURN r;
  END $f$;

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1,cust2,ops,support,boss,ai,ckA,ckB,ckC,ckD,ckP,ckQ,ckU]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES
    (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2'),
    (ops,'admin','operations','Ops'),(support,'admin','support','Support'),(boss,'admin','super_admin','Boss'),(ai,'admin','ai_quality','AI'),
    (ckA,'cook',NULL,'Cook A'),(ckB,'cook',NULL,'Cook B'),(ckC,'cook',NULL,'Cook C'),(ckD,'cook',NULL,'Cook D'),
    (ckP,'cook',NULL,'Cook P'),(ckQ,'cook',NULL,'Cook Q'),(ckU,'cook',NULL,'Cook U')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name, active = true;
  INSERT INTO mymeal.cook_profiles (user_id, area, verification_status, documents, background_recorded) VALUES
    (ckA,'Baner','approved','[]',true),(ckB,'Baner','approved','[]',true),(ckC,'Baner','approved','[]',true),(ckD,'Baner','approved','[]',true),
    (ckP,'Baner','submitted','[{"name":"id-card"}]',false),(ckQ,'Baner','submitted','[{"name":"id-card"}]',false),(ckU,'Baner','submitted','[]',false)
    ON CONFLICT (user_id) DO UPDATE SET verification_status = EXCLUDED.verification_status, documents = EXCLUDED.documents, background_recorded = EXCLUDED.background_recorded, area = EXCLUDED.area;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');

  -- ===== AC-ADM-04 / 05 cook verification goes one step at a time, with a reason to reject =====
  t := pg_temp.as_user(support, format('select mymeal.review_cook(%L, %L)', ckP, 'documents_checked'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-01 support reviewed a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.review_cook(%L, %L)', ckP, 'documents_checked'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-01 a customer reviewed a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L)', ckP, 'documents_checked'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 first step refused (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L)', ckP, 'approved'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 a step was skipped (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L)', ckP, 'background_check'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-05 background check entered without a result (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L, null, true)', ckP, 'background_check'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 background step refused (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L)', ckP, 'approved'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 approval refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id = ckP AND verification_status = 'approved' AND background_recorded;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-04 cook not approved'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_reviews WHERE cook_id = ckP AND decided_by = ops;
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL AC-ADM-05 expected 3 review rows, got %', c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'cook_review' AND subject_user_id = ckP AND actor_id = ops;
  IF c <> 3 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 expected 3 audit rows, got %', c; END IF;  n := n + 1;

  t := pg_temp.as_user(ops, format('update mymeal.cook_profiles set verification_status = %L where user_id = %L', 'approved', ckQ));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 a direct update skipped the steps (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L)', ckQ, 'rejected'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-05 rejected without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L, %L)', ckQ, 'rejected', 'ID does not match'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-05 rejection refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = ckQ AND message LIKE '%ID does not match%';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-05 the cook was not told why'; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.review_cook(%L, %L, %L)', ckQ, 'submitted', 'new papers'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 operations reopened a rejection (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(boss, format('select mymeal.review_cook(%L, %L)', ckQ, 'submitted'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 reopened without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(boss, format('select mymeal.review_cook(%L, %L, %L)', ckQ, 'submitted', 'new papers'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-04 super admin could not reopen (%)', t; END IF;  n := n + 1;

  -- ===== AC-ADM-06 documents are for operations and super admin only =====
  t := pg_temp.as_user(support, 'select documents from mymeal.cook_profiles');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 support read the documents column (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.cook_documents(%L)', ckP));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 support read documents (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ai, format('select mymeal.cook_documents(%L)', ckP));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 AI quality read documents (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ckA, format('select mymeal.cook_documents(%L)', ckP));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 another cook read documents (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.cook_documents(%L)', ckP));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 a customer read documents (%)', t; END IF;  n := n + 1;
  t := pg_temp.val_as(ops, format('select mymeal.cook_documents(%L)::text', ckP));
  IF t NOT LIKE '%id-card%' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 operations could not read documents'; END IF;  n := n + 1;
  t := pg_temp.val_as(ckP, format('select mymeal.cook_documents(%L)::text', ckP));
  IF t NOT LIKE '%id-card%' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 a cook could not read their own documents'; END IF;  n := n + 1;
  t := pg_temp.as_user(support, 'select user_id, verification_status, area from mymeal.cook_profiles');
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 support lost the other columns (%)', t; END IF;  n := n + 1;

  -- ===== AC-ADM-07 only an approved cook can hold a home =====
  INSERT INTO mymeal.assignments (id, household_id, status, start_date, meals, visit_start, visit_end) VALUES
    (a1, h1, 'needs_assignment', today - 5, '{breakfast}', '08:00', '10:00'),
    (a2, h2, 'needs_assignment', today - 5, '{breakfast}', '08:30', '09:30');
  BEGIN
    INSERT INTO mymeal.assignments (household_id, cook_id, status, start_date) VALUES (h1, ckU, 'requested', today);
    RAISE EXCEPTION 'FAIL AC-ADM-07 an unapproved cook was given a home';
  EXCEPTION WHEN check_violation THEN NULL; END;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L)', a1, ckU));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-07 assigned an unapproved cook (%)', t; END IF;  n := n + 1;

  -- ===== AC-ADM-11..14 assign, clash, accept, decline =====
  t := pg_temp.as_user(support, format('select mymeal.assign_cook(%L, %L)', a1, ckA));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-01 support assigned a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L)', a1, ckA));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 assign refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a1 AND status = 'requested' AND cook_id = ckA;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-13 assignment not requested'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = ckA AND message LIKE '%waiting for your answer%';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-13 the cook was not asked'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cust1;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ADM-13 the home was told before the cook accepted'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'assign_cook' AND actor_id = ops AND subject_user_id = ckA;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-02 assignment not audited'; END IF;  n := n + 1;

  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L)', a2, ckA));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 a clash was saved without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L, %L)', a2, ckA, 'Only cook nearby'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-14 override refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE action = 'assign_cook' AND details ->> 'override_reason' = 'Only cook nearby';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-14 override not logged'; END IF;  n := n + 1;

  t := pg_temp.as_user(ckB, format('select mymeal.respond_assignment(%L, true)', a1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 the wrong cook answered (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ckA, format('select mymeal.respond_assignment(%L, false)', a2));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 declined without a reason (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ckA, format('select mymeal.respond_assignment(%L, true)', a1));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 accept refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.notifications WHERE user_id = cust1 AND message LIKE '%will be cooking for you%';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-13 the home was not told after accept'; END IF;  n := n + 1;
  t := pg_temp.as_user(ckA, format('select mymeal.respond_assignment(%L, false, %L)', a2, 'Too far'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-13 decline refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a2 AND status = 'needs_assignment' AND cook_id IS NULL AND decline_reason = 'Too far' AND declined_by = ckA;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-13 decline did not return the home to the queue'; END IF;  n := n + 1;

  -- ===== AC-ADM-12 the status path =====
  t := pg_temp.as_user(ops, format('select mymeal.move_assignment(%L, %L)', a1, 'completed'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-12 accepted went straight to completed (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.move_assignment(%L, %L)', a1, 'active'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-12 support moved an assignment (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.move_assignment(%L, %L)', a1, 'active'));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-12 accepted to active refused (%)', t; END IF;  n := n + 1;
  BEGIN
    UPDATE mymeal.assignments SET status = 'requested' WHERE id = a1;
    RAISE EXCEPTION 'FAIL AC-ADM-12 a direct update moved active back to requested';
  EXCEPTION WHEN check_violation THEN NULL; END;  n := n + 1;

  -- ===== AC-ADM-16 one day with a different cook =====
  t := pg_temp.as_user(ops, format('select mymeal.change_for_day(%L, %L, %L)', a1, today + 1, ckB));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-16 one-day change refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignment_overrides WHERE assignment_id = a1 AND day = today + 1 AND cook_id = ckB;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-16 override not saved'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a1 AND cook_id = ckA;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-16 the assignment itself changed'; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.change_for_day(%L, %L, %L)', a1, today + 1, ckU));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-16 an unapproved cook took a day (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.change_for_day(%L, %L, %L)', a1, today - 30, ckB));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-16 a day with no visit was changed (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.change_for_day(%L, %L, %L)', a1, today + 2, ckB));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-16 support changed a day (%)', t; END IF;  n := n + 1;
  -- a customer sees none of the overrides or decisions
  t := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.assignment_overrides');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-10 a customer saw overrides'; END IF;  n := n + 1;
  t := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.cook_reviews');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-10 a customer saw cook reviews'; END IF;  n := n + 1;
  t := pg_temp.val_as(support, 'select count(*)::text from mymeal.cook_reviews');
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL AC-ADM-06 support saw cook reviews'; END IF;  n := n + 1;
  t := pg_temp.val_as(ops, 'select (count(*) > 0)::text from mymeal.cook_reviews');
  IF t <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ADM-05 operations could not see cook reviews'; END IF;  n := n + 1;

  -- reviews are append-only
  t := pg_temp.as_user(ops, 'update mymeal.cook_reviews set reason = ''edited''');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-05 operations edited a review (%)', t; END IF;  n := n + 1;
  BEGIN
    UPDATE mymeal.cook_reviews SET reason = 'edited';
    RAISE EXCEPTION 'FAIL AC-ADM-05 the table owner edited a review';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF; END;  n := n + 1;

  -- ===== AC-ADM-20 turning a cook off, and deleting one =====
  t := pg_temp.as_user(support, format('select mymeal.set_cook_active(%L, false)', ckC));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 support turned a cook off (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.set_cook_active(%L, false)', ckC));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 turn off refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.users WHERE id = ckC AND NOT active;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-20 cook still active'; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.assign_cook(%L, %L)', a2, ckC));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-07 a turned-off cook was assigned (%)', t; END IF;  n := n + 1;

  INSERT INTO mymeal.assignments (id, household_id, cook_id, status, start_date, meals, visit_start, visit_end)
    VALUES (a3, h2, ckD, 'active', today - 3, '{dinner}', '18:00', '20:00');
  t := pg_temp.as_user(ops, format('select mymeal.delete_cook(%L)', ckD));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 deleted a cook with upcoming meals and no replacement (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.delete_cook(%L, %L::jsonb)', ckD, json_build_object(a3, ckD)::text));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 a cook replaced themselves (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(support, format('select mymeal.delete_cook(%L, %L::jsonb)', ckD, json_build_object(a3, ckB)::text));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 support deleted a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(ops, format('select mymeal.delete_cook(%L, %L::jsonb)', ckD, json_build_object(a3, ckB)::text));
  IF t <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ADM-20 delete refused (%)', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.cook_profiles cp JOIN mymeal.users u ON u.id = cp.user_id WHERE cp.user_id = ckD AND cp.removed_at IS NOT NULL AND NOT u.active;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-20 deleted cook not removed'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE household_id = h2 AND cook_id = ckB AND status = 'requested' AND start_date = today + 1;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-20 the replacement was not asked'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a3 AND end_date = today;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-20 the old assignment did not end today'; END IF;  n := n + 1;

  -- ===== AC-ADM-21 stop after today =====
  t := pg_temp.as_user(support, format('select mymeal.stop_after_today(%L)', ckA));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ADM-21 support stopped a cook (%)', t; END IF;  n := n + 1;
  t := pg_temp.val_as(ops, format('select mymeal.stop_after_today(%L)::text', ckA));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL AC-ADM-21 expected 1 assignment stopped, got %', t; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE id = a1 AND end_date = today;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-21 running assignment did not end today'; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.assignments WHERE household_id = h1 AND status = 'needs_assignment' AND cook_id IS NULL AND start_date = today + 1 AND meals = '{breakfast}';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ADM-21 the home was not put in the queue'; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

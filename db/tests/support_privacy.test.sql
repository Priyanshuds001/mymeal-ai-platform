-- Spec 013 part B: AC-ACC-19 to 23 (complaints and tickets), AC-ACC-25, 26 (choices), AC-ACC-27 to 29 (export and delete requests). Needs migrations 0001..0029.
-- One DO block; a failed check raises "FAIL <AC> ..."; success ends with ERROR "PASSED <n> assertions" so everything rolls back.
DO $t$
DECLARE
  n int := 0;  c int;  t text;  r text;  r2 text;
  today date := mymeal.india_today();
  cust1 uuid := gen_random_uuid();  cust2 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();     h2 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();     p2 uuid := gen_random_uuid();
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

  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust1, cust2]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust1,'customer',NULL,'Cust1'),(cust2,'customer',NULL,'Cust2')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h1,cust1,'Kulkarni','Baner'),(h2,cust2,'Sharma','Baner');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation, is_account_holder) VALUES (p1,h1,'Asha','self',true),(p2,h2,'Meera','self',true);

  -- ===== AC-ACC-20 raising a complaint =====
  t := pg_temp.as_user(cust2, format('select mymeal.raise_complaint(%L, %L, %L, %L)', h1, 'late_meal', 'Lunch', 'Lunch came an hour late today'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-23 another household raised a complaint for this home (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)', h1, 'refund', 'Lunch', 'Lunch came an hour late today'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ACC-20 an unknown category was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)', h1, 'late_meal', 'Lunch', 'late'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ACC-20 a one-word complaint was accepted (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'late_meal', 'Lunch today', 'Lunch came an hour late today'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND ticket_no = r::bigint AND type = 'late_or_missed' AND priority = 'normal' AND NOT in_safety_log AND meal_label = 'Lunch today';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-20 a late-meal complaint was not mapped (%)', c; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'portion', NULL, 'The portion of dal was very small'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND ticket_no = r::bigint AND type = 'food_quality' AND meal_label IS NULL;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-20 a portion complaint was not mapped to quality (%)', c; END IF;  n := n + 1;

  -- ===== AC-ACC-21 a reaction word makes it a safety complaint, even under another category =====
  r := pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'other', 'Dinner', 'My son had a rash after dinner'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND ticket_no = r::bigint AND type = 'allergy_safety' AND priority = 'safety' AND in_safety_log AND due_at <= opened_at + interval '1 hour';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-21 a reaction was not put in the safety log at once (%)', c; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'allergy', NULL, 'Something felt wrong after the meal'));
  SELECT count(*) INTO c FROM mymeal.complaints WHERE household_id = h1 AND ticket_no = r::bigint AND type = 'allergy_safety' AND in_safety_log;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-21 an Allergy complaint was not a safety complaint (%)', c; END IF;  n := n + 1;

  -- ===== AC-ACC-19, 23 my tickets =====
  r := pg_temp.val_as(cust1, format('select count(*)::text from mymeal.my_complaints(%L)', h1));
  IF r <> '4' THEN RAISE EXCEPTION 'FAIL AC-ACC-19 the owner does not see their four tickets (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust2, format('select count(*)::text from mymeal.my_complaints(%L)', h1));
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-ACC-23 another household saw these tickets (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, format('select status_label from mymeal.my_complaints(%L) where detail like %L', h1, '%an hour late%'));
  IF r <> 'New' THEN RAISE EXCEPTION 'FAIL AC-ACC-19 a fresh ticket is not New (%)', r; END IF;  n := n + 1;
  UPDATE mymeal.complaints SET notes = ARRAY['internal staff note'] WHERE household_id = h1 AND detail LIKE '%an hour late%';
  r := pg_temp.val_as(cust1, format('select status_label from mymeal.my_complaints(%L) where detail like %L', h1, '%an hour late%'));
  IF r <> 'In review' THEN RAISE EXCEPTION 'FAIL AC-ACC-19 a ticket with staff work is not In review (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM pg_proc WHERE proname = 'my_complaints' AND pronamespace = 'mymeal'::regnamespace AND pg_get_function_result(oid) ILIKE '%notes%';
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ACC-23 the ticket list can return staff notes'; END IF;  n := n + 1;
  UPDATE mymeal.complaints SET status = 'closed' WHERE household_id = h1 AND detail LIKE '%an hour late%';
  r := pg_temp.val_as(cust1, format('select status_label from mymeal.my_complaints(%L) where detail like %L', h1, '%an hour late%'));
  IF r <> 'Closed' THEN RAISE EXCEPTION 'FAIL AC-ACC-19 a closed ticket is not Closed (%)', r; END IF;  n := n + 1;
  r := pg_temp.val_as(cust1, 'select count(*)::text from mymeal.complaints');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-ACC-23 a customer read the complaints table directly (%)', r; END IF;  n := n + 1;

  -- the cap: five open complaints at most (three are open now: portion, rash, allergy)
  PERFORM pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'other', NULL, 'Another problem to report one'));
  PERFORM pg_temp.val_as(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)::text', h1, 'other', NULL, 'Another problem to report two'));
  t := pg_temp.as_user(cust1, format('select mymeal.raise_complaint(%L, %L, %L, %L)', h1, 'other', NULL, 'Another problem to report three'));
  IF t <> '23514' THEN RAISE EXCEPTION 'FAIL AC-ACC-20 more than five open complaints were accepted (%)', t; END IF;  n := n + 1;

  -- ===== AC-ACC-25, 26 the choices =====
  r := pg_temp.val_as(cust1, format('select meal_photos::text || share_notes::text from mymeal.my_privacy(%L)', h1));
  IF r <> 'falsetrue' THEN RAISE EXCEPTION 'FAIL AC-ACC-25 the defaults are not photos off and notes on (%)', r; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_privacy_choice(%L, %L, true)::text', h1, 'meal_photos'));
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_privacy_choice(%L, %L, true)::text', h1, 'meal_photos'));
  SELECT count(*) INTO c FROM mymeal.privacy_choices WHERE household_id = h1 AND choice = 'meal_photos';
  r := pg_temp.val_as(cust1, format('select meal_photos::text from mymeal.my_privacy(%L)', h1));
  IF c <> 1 OR r <> 'true' THEN RAISE EXCEPTION 'FAIL AC-ACC-25 a repeated choice added a record or was lost (% %)', c, r; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.set_privacy_choice(%L, %L, false)::text', h1, 'share_notes'));
  r := pg_temp.val_as(cust1, format('select share_notes::text from mymeal.my_privacy(%L)', h1));
  IF r <> 'false' THEN RAISE EXCEPTION 'FAIL AC-ACC-26 turning notes off did not take (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.set_privacy_choice(%L, %L, true)', h1, 'meal_photos'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-25 another household changed these choices (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.set_privacy_choice(%L, %L, true)', h1, 'dinner_photos'));
  IF t <> '22023' THEN RAISE EXCEPTION 'FAIL AC-ACC-25 an unknown choice was accepted (%)', t; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, 'update mymeal.privacy_choices set is_on = false');
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-25 a customer edited a consent record (%)', t; END IF;  n := n + 1;
  BEGIN
    UPDATE mymeal.privacy_choices SET is_on = false;
    RAISE EXCEPTION 'FAIL AC-ACC-25 a consent record was changed';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF; n := n + 1; END;

  -- ===== AC-ACC-27 export request =====
  r := pg_temp.val_as(cust1, format('select mymeal.request_export(%L)::text', h1));
  r2 := pg_temp.val_as(cust1, format('select mymeal.request_export(%L)::text', h1));
  SELECT count(*) INTO c FROM mymeal.data_requests WHERE household_id = h1 AND kind = 'export' AND status = 'requested';
  IF r <> r2 OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-27 asking twice made two export requests (% %)', r, c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.request_export(%L)', h1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-27 another household asked for this export (%)', t; END IF;  n := n + 1;
  r := pg_temp.val_as(cust2, 'select count(*)::text from mymeal.data_requests');
  IF r <> '0' THEN RAISE EXCEPTION 'FAIL AC-ACC-27 another household saw these requests (%)', r; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('insert into mymeal.data_requests (household_id, kind) values (%L, %L)', h1, 'delete'));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-29 a customer wrote a request row directly (%)', t; END IF;  n := n + 1;

  -- ===== AC-ACC-28, 29 delete request, its waiting period, and cancelling it =====
  PERFORM pg_temp.val_as(cust1, format('select mymeal.start_trial(%L)::text', h1));
  r := pg_temp.val_as(cust1, format('select mymeal.request_delete(%L)::text', h1));
  IF r::date <> today + 14 THEN RAISE EXCEPTION 'FAIL AC-ACC-29 the waiting period is not 14 days (%)', r; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.subscriptions WHERE household_id = h1 AND status IN ('pending_payment', 'active', 'paused');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-ACC-28 the subscription did not end (%)', c; END IF;  n := n + 1;
  r2 := pg_temp.val_as(cust1, format('select mymeal.request_delete(%L)::text', h1));
  SELECT count(*) INTO c FROM mymeal.data_requests WHERE household_id = h1 AND kind = 'delete' AND status = 'requested';
  IF r2 <> r OR c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-29 a second tap made a second delete request (% %)', r2, c; END IF;  n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE subject_household_id = h1 AND action IN ('delete_requested', 'export_requested');
  IF c < 2 THEN RAISE EXCEPTION 'FAIL AC-ACC-29 the requests were not audited (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust2, format('select mymeal.cancel_delete(%L)', h1));
  IF t <> '42501' THEN RAISE EXCEPTION 'FAIL AC-ACC-29 another household cancelled this delete (%)', t; END IF;  n := n + 1;
  PERFORM pg_temp.val_as(cust1, format('select mymeal.cancel_delete(%L)::text', h1));
  SELECT count(*) INTO c FROM mymeal.data_requests WHERE household_id = h1 AND kind = 'delete' AND status = 'cancelled';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL AC-ACC-29 the delete request was not cancelled (%)', c; END IF;  n := n + 1;
  t := pg_temp.as_user(cust1, format('select mymeal.cancel_delete(%L)', h1));
  IF t <> 'P0002' THEN RAISE EXCEPTION 'FAIL AC-ACC-29 cancelled a request that was not there (%)', t; END IF;  n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

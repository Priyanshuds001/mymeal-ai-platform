-- Spec 016 part D (AC-CKR-13). Needs migrations 0001..0046. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text;
  ph uuid := gen_random_uuid(); em uuid := gen_random_uuid(); other uuid := gen_random_uuid(); app jsonb;
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE || ' ' || SQLERRM; END;
    RESET ROLE;
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, phone, phone_confirmed_at) VALUES (ph, '910000000001', now()), (other, '910000000002', now());
  INSERT INTO auth.users (id, email) VALUES (em, em || '@t.test');
  app := jsonb_build_object('name', 'Meena', 'homeArea', 'Baner', 'travelAreas', '["Baner"]'::jsonb, 'years', 3, 'languages', '["Hindi"]'::jsonb,
    'cuisines', '["Gujarati"]'::jsonb, 'skills', '[]'::jsonb, 'slots', '["0-morning","2-evening"]'::jsonb, 'homesPerDay', 2, 'backgroundCheck', true);

  t := pg_temp.run(em, format('select mymeal.submit_cook_application(%L)::text', app));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL applied without a phone code %', t; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.submit_cook_application(%L)::text', app));
  IF t NOT LIKE 'ERR 22023 upload your photo ID%' THEN RAISE EXCEPTION 'FAIL applied without documents %', t; END IF; n := n + 1;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('cook-files', ph || '/photo_id/a.jpg'), ('cook-files', ph || '/address_proof/b.jpg');
  t := pg_temp.run(ph, format('select mymeal.add_cook_file(''photo_id'', %L)::text', ph || '/photo_id/a.jpg'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL applicant cannot add a document %', t; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.add_cook_file(''address_proof'', %L)::text', ph || '/address_proof/b.jpg'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL second document %', t; END IF;
  t := pg_temp.run(other, format('select mymeal.add_cook_file(''photo_id'', %L)::text', ph || '/photo_id/a.jpg'));
  IF t NOT LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL claimed another person''s file'; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.submit_cook_application(%L)::text', app - 'backgroundCheck'));
  IF t NOT LIKE 'ERR 22023 agree%' THEN RAISE EXCEPTION 'FAIL no consent %', t; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.submit_cook_application(%L)::text', app || '{"slots":["9-night"]}'));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL bad slot %', t; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.submit_cook_application(%L)::text', app));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL apply %', t; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.users u JOIN mymeal.cook_profiles cp ON cp.user_id = u.id WHERE u.id = ph AND u.role = 'customer' AND cp.verification_status = 'submitted';
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL stored as submitted without the cook role'; END IF; n := n + 1;
  PERFORM pg_temp.run(ph, format('update mymeal.cook_profiles set background_recorded = true where user_id = %L returning 1::text', ph));
  SELECT count(*) INTO c FROM mymeal.cook_profiles WHERE user_id = ph AND background_recorded;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL the applicant recorded their own background check'; END IF; n := n + 1;
  t := pg_temp.run(ph, 'select mymeal.my_cook_application()::text');
  IF (t::jsonb->>'status') <> 'submitted' OR jsonb_array_length(t::jsonb->'answers'->'slots') <> 2 THEN RAISE EXCEPTION 'FAIL status %', t; END IF; n := n + 1;
  IF pg_temp.run(other, 'select mymeal.my_cook_application()::text') <> 'ok' THEN RAISE EXCEPTION 'FAIL saw an application that is not theirs'; END IF; n := n + 1;
  IF pg_temp.run(ph, 'select mymeal.cook_today()::text') NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL an applicant used the cook app'; END IF; n := n + 1;
  UPDATE mymeal.cook_profiles SET verification_status = 'rejected' WHERE user_id = ph;
  INSERT INTO mymeal.cook_reviews (cook_id, from_status, to_status, reason) VALUES (ph, 'submitted', 'rejected', 'The photo is not readable');
  t := pg_temp.run(ph, 'select mymeal.my_cook_application()::text');
  IF (t::jsonb->>'reason') <> 'The photo is not readable' THEN RAISE EXCEPTION 'FAIL reason %', t; END IF; n := n + 1;
  t := pg_temp.run(ph, format('select mymeal.submit_cook_application(%L)::text', app));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL sent again after a decision %', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

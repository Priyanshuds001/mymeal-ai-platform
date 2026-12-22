-- Spec 027 (AC-SF2-07). A phone the cook has signed in on keeps working when someone else locks the name.
DO $t$
DECLARE
  cook uuid := gen_random_uuid();
  who text := 'Zed ' || substr(gen_random_uuid()::text, 1, 8);
  key text; other text; j jsonb; i int; n int := 0;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (cook, 'cook-' || cook || '@example.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cook, 'cook', who)
    ON CONFLICT (id) DO UPDATE SET role = 'cook', full_name = who;
  INSERT INTO mymeal.cook_credentials (user_id, sign_in_name, sign_in_key, pin_hash)
    VALUES (cook, who, lower(who), extensions.crypt('4821', extensions.gen_salt('bf', 10)));

  SET LOCAL ROLE service_role;
  key := mymeal.remember_cook_phone(cook);
  IF key !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'FAIL key %', key; END IF; n := n + 1;

  -- someone else guesses until the name is locked
  FOR i IN 1..5 LOOP PERFORM mymeal.verify_cook_sign_in(who, '0000', NULL); END LOOP;
  IF (mymeal.verify_cook_sign_in(who, '4821', NULL) ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL an unknown phone got past the lock'; END IF; n := n + 1;
  IF (mymeal.verify_cook_sign_in(who, '4821', repeat('b', 64)) ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL a made-up key got past the lock'; END IF; n := n + 1;
  IF NOT (mymeal.verify_cook_sign_in(who, '4821', key) ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL the cook''s own phone is locked out'; END IF; n := n + 1;

  -- the known phone has its own five tries, then it is forgotten
  FOR i IN 1..5 LOOP PERFORM mymeal.verify_cook_sign_in(who, '0000', key); END LOOP;
  IF (mymeal.verify_cook_sign_in(who, '4821', key) ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL five wrong PINs on the phone did not forget it'; END IF; n := n + 1;

  -- a new PIN forgets every phone
  other := mymeal.remember_cook_phone(cook);
  RESET ROLE;
  UPDATE mymeal.cook_credentials SET pin_hash = extensions.crypt('1111', extensions.gen_salt('bf', 10)) WHERE user_id = cook;
  SET LOCAL ROLE service_role;
  IF (mymeal.verify_cook_sign_in(who, '1111', other) ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL the phone survived a new PIN'; END IF; n := n + 1;
  RESET ROLE;

  -- nobody else may call these
  IF has_function_privilege('authenticated', 'mymeal.verify_cook_sign_in(text,text,text)', 'execute')
    OR has_function_privilege('anon', 'mymeal.remember_cook_phone(uuid)', 'execute')
    OR has_table_privilege('authenticated', 'mymeal.cook_phones', 'select') THEN RAISE EXCEPTION 'FAIL open to a phone'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

-- Spec 004 AC-ONB-40: staff cannot save a child who has no date of birth.
-- Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  r record; v record;
  got text;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  cust uuid := gen_random_uuid();  ops uuid := gen_random_uuid();  h1 uuid := gen_random_uuid();  who uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'Cust'), (ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust, 'TEST home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation) VALUES (who, h1, 'TEST one', 'child');
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, who, 'given', 'v0');

  FOR r IN SELECT * FROM (VALUES
    ('a child with only an age',               'child', 8::int, NULL::date,                             '{"height_cm":120}'::jsonb, 'refused'),
    ('a 17-year-old who is not "child"',       'other', 17,     NULL,                                   '{"height_cm":120}',        'refused'),
    ('a child with no age',                    'child', NULL,   NULL,                                   '{"height_cm":120}',        'refused'),
    ('no age, but a child''s goal',            'other', NULL,   NULL,                                   '{"goal":"healthy_growth"}', 'refused'),
    ('a child, with the date in this save',    'child', 8,      NULL,                                   jsonb_build_object('birth_date', today - interval '9 years'), 'ok'),
    ('a child with a date already',            'child', NULL,   (today - interval '8 years')::date,     '{"height_cm":120}',        'ok'),
    ('a child, the date box sent empty',       'child', NULL,   (today - interval '8 years')::date,     '{"height_cm":120,"birth_date":null}', 'ok'),
    ('an adult with only an age',              'spouse', 18,    NULL,                                   '{"height_cm":170}',        'ok'),
    ('a grown-up child with only an age',      'child', 30,     NULL,                                   '{"height_cm":170}',        'ok'),
    ('a new adult with no age yet',            'other', NULL,   NULL,                                   '{"height_cm":170}',        'ok')
  ) x(what, rel, age, born, patch, want) LOOP
    UPDATE mymeal.health_profiles SET relation = r.rel, age_years = r.age, birth_date = r.born, height_cm = 100, goal = NULL WHERE id = who;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM mymeal.admin_save_member(who, 'test', r.patch, '{}', '{}', '{peanut}', '{}', '{}', '{}', NULL);
      got := 'ok';
    EXCEPTION WHEN check_violation THEN got := CASE WHEN SQLERRM LIKE 'give their date of birth%' THEN 'refused' ELSE SQLERRM END; END;
    RESET ROLE;
    IF got <> r.want THEN RAISE EXCEPTION 'FAIL AC-ONB-40 %: wanted %, got %', r.what, r.want, got; END IF; n := n + 1;
    SELECT * INTO v FROM mymeal.health_profiles WHERE id = who;
    IF v.birth_date IS NOT NULL AND v.age_years IS NOT NULL THEN RAISE EXCEPTION 'FAIL AC-ONB-40 %: both a date and an age are kept', r.what; END IF; n := n + 1;
    -- a refused save changes nothing, the allergy included
    IF r.want = 'refused' AND (v.height_cm <> 100 OR EXISTS (SELECT 1 FROM mymeal.allergies WHERE profile_id = who)) THEN RAISE EXCEPTION 'FAIL AC-ONB-40 %: part of a refused save was kept', r.what; END IF; n := n + 1;
    DELETE FROM mymeal.allergies WHERE profile_id = who;
  END LOOP;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

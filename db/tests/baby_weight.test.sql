-- Spec 004 AC-ONB-37: a weight under 10 kg is accepted for a child under 2 only.
-- Expected result: ERROR "PASSED <n> assertions".
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN check_violation THEN RETURN 'refused'; END $f$;
DO $t$
DECLARE
  n int := 0;
  r record;
  got text;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  cust uuid := gen_random_uuid();  ops uuid := gen_random_uuid();  h1 uuid := gen_random_uuid();  kid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[cust, ops]) x;
  INSERT INTO mymeal.users (id, role, admin_role, full_name) VALUES (cust,'customer',NULL,'Cust'), (ops,'admin','operations','Ops')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, admin_role = EXCLUDED.admin_role, full_name = EXCLUDED.full_name;
  INSERT INTO mymeal.households (id, owner_id, name) VALUES (h1, cust, 'TEST home');
  INSERT INTO mymeal.health_profiles (id, household_id, name, relation) VALUES (kid, h1, 'TEST kid', 'child');
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version) VALUES (h1, kid, 'given', 'v0');

  FOR r IN SELECT * FROM (VALUES
    ('a one-year-old of 9 kg',           NULL::date,                                       1,    9.0, 'ok'),
    ('a newborn of 2 kg',                NULL,                                             0,    2.0, 'ok'),
    ('less than 2 kg',                   NULL,                                             0,    1.9, 'refused'),
    ('a two-year-old of 9 kg',           NULL,                                             2,    9.0, 'refused'),
    ('a two-year-old of 10 kg',          NULL,                                             2,   10.0, 'ok'),
    ('no age at all',                    NULL,                                             NULL, 9.0, 'refused'),
    ('two years old tomorrow',           (today + 1 - interval '2 years')::date,           NULL, 9.0, 'ok'),
    ('two years old for a week',         (today - 7 - interval '2 years')::date,           NULL, 9.0, 'refused'),
    ('a birth date beats a typed age',   (today - interval '8 years')::date,               1,    9.0, 'refused'),
    ('over 300 kg',                      NULL,                                             1,  301.0, 'refused')
  ) v(what, born, age, kg, want) LOOP
    UPDATE mymeal.health_profiles SET weight_kg = NULL, birth_date = NULL, age_years = NULL WHERE id = kid;
    got := pg_temp.try(format('UPDATE mymeal.health_profiles SET birth_date = %L, age_years = %L, weight_kg = %L WHERE id = %L', r.born, r.age, r.kg, kid));
    IF got <> r.want THEN RAISE EXCEPTION 'FAIL AC-ONB-37 %: wanted %, got %', r.what, r.want, got; END IF; n := n + 1;
  END LOOP;

  -- raising the age later is checked too
  UPDATE mymeal.health_profiles SET birth_date = NULL, age_years = 1, weight_kg = 9 WHERE id = kid;
  IF pg_temp.try(format('UPDATE mymeal.health_profiles SET age_years = 30 WHERE id = %L', kid)) <> 'refused' THEN RAISE EXCEPTION 'FAIL AC-ONB-37 an adult was left at 9 kg'; END IF; n := n + 1;

  -- a child who has since turned 2 can still have other details changed
  ALTER TABLE mymeal.health_profiles DISABLE TRIGGER health_profiles_weight_age;
  UPDATE mymeal.health_profiles SET age_years = 2 WHERE id = kid;
  ALTER TABLE mymeal.health_profiles ENABLE TRIGGER health_profiles_weight_age;
  IF pg_temp.try(format('UPDATE mymeal.health_profiles SET name = %L WHERE id = %L', 'TEST new name', kid)) <> 'ok' THEN RAISE EXCEPTION 'FAIL AC-ONB-37 another edit was refused'; END IF; n := n + 1;

  -- the admin's edit follows the same rule
  UPDATE mymeal.health_profiles SET age_years = 1, weight_kg = 9, goal = 'healthy_growth' WHERE id = kid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ops, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM mymeal.admin_edit_member(kid, 'test', '{"weight_kg": 8.5}'::jsonb);  n := n + 1;
  BEGIN
    PERFORM mymeal.admin_edit_member(kid, 'test', jsonb_build_object('birth_date', today - 3000));
    got := 'ok';
  EXCEPTION WHEN check_violation THEN got := 'refused'; END;
  RESET ROLE;
  IF got <> 'refused' THEN RAISE EXCEPTION 'FAIL AC-ONB-37 an admin left an older child at 8.5 kg'; END IF; n := n + 1;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;

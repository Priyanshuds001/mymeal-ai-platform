-- Spec 017 part C (AC-ADM-25 to 27, 34, 36, 37). Needs migrations 0001..0050. Rolls back: ends by raising PASSED.
DO $t$
DECLARE
  n int := 0; c int; t text; j jsonb; home uuid; kid uuid; holder uuid;
  ops uuid := gen_random_uuid(); sup uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); cust uuid := gen_random_uuid();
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
  INSERT INTO auth.users (id, email) SELECT x, x || '@t.test' FROM unnest(ARRAY[ops, sup, boss, cust]) x;
  UPDATE auth.users SET phone = '910000000001' WHERE id = cust;
  UPDATE mymeal.users SET role = 'admin', admin_role = CASE id WHEN ops THEN 'operations' WHEN sup THEN 'support' ELSE 'super_admin' END WHERE id IN (ops, sup, boss);

  t := pg_temp.run(cust, 'select mymeal.admin_customers()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL customer listed customers %', t; END IF; n := n + 1;
  t := pg_temp.run(sup, $q$select mymeal.admin_create_home('+919999999999', 'TEST home', 'A-1', 'Baner', '{}', '{lunch}', '{TEST one}')::text$q$);
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support added a home %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, $q$select mymeal.admin_create_home('+919999999998', 'TEST home', 'A-1', 'Baner', '{}', '{lunch}', '{TEST one}')::text$q$);
  IF t NOT LIKE 'ERR P0002 no customer account%' THEN RAISE EXCEPTION 'FAIL home without an account %', t; END IF; n := n + 1;
  UPDATE auth.users SET phone = '919999999998' WHERE id = cust;
  t := pg_temp.run(ops, $q$select mymeal.admin_create_home('+919999999998', 'TEST home', 'A-1', 'Baner', '{Eggs allowed}', '{lunch}', '{TEST one,TEST two}')::text$q$);
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL add home %', t; END IF; home := t::uuid; n := n + 1;
  t := pg_temp.run(ops, $q$select mymeal.admin_create_home('+919999999998', 'TEST again', '', '', '{}', '{}', '{x}')::text$q$);
  IF t NOT LIKE 'ERR 23505%' THEN RAISE EXCEPTION 'FAIL second home %', t; END IF; n := n + 1;

  j := pg_temp.run(sup, format('select mymeal.admin_home(%L)::text', home))::jsonb;
  IF jsonb_array_length(j->'members') <> 2 OR (j->'members'->0->>'consent')::boolean OR j::text ~ 'heightCm|conditions|allerg' THEN RAISE EXCEPTION 'FAIL home page %', j; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = sup AND action = 'open_home' AND subject_household_id = home;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL opening not logged'; END IF; n := n + 1;
  holder := (j->'members'->0->>'id')::uuid; kid := (j->'members'->1->>'id')::uuid;
  j := pg_temp.run(sup, 'select mymeal.admin_customers()::text')::jsonb;
  IF NOT j @> jsonb_build_array(jsonb_build_object('householdId', home, 'people', 2)) OR j::text ~ 'allerg|condition' THEN RAISE EXCEPTION 'FAIL list %', j; END IF; n := n + 1;

  t := pg_temp.run(ops, format($q$select mymeal.admin_save_home(%L, 'TEST renamed', 'B-2', 'Aundh', '123', '{}', '{}', '{}', '', true)::text$q$, home));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL bad number %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format($q$select mymeal.admin_save_home(%L, 'TEST renamed', 'B-2', 'Aundh', '+919999999998', '{Jain cooking}', '{Poha}', '{}', 'mild', false)::text$q$, home));
  SELECT count(*) INTO c FROM mymeal.household_preferences WHERE household_id = home AND food_rules = '{Jain cooking}' AND NOT ai_menus_need_approval;
  IF t LIKE 'ERR%' OR c <> 1 THEN RAISE EXCEPTION 'FAIL save home %', t; END IF; n := n + 1;

  t := pg_temp.run(sup, format($q$select mymeal.admin_reveal_member(%L, 'call')::text$q$, kid));
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL support saw health %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format($q$select mymeal.admin_reveal_member(%L, '')::text$q$, kid));
  IF t NOT LIKE 'ERR 22023%' THEN RAISE EXCEPTION 'FAIL revealed without a reason %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format($q$select mymeal.admin_save_member(%L, 'asked', '{"name":"TEST two","height_cm":120}', '{}', '{}', '{peanut}', '{}', '{0}', '{}', 'fruits_milk')::text$q$, kid));
  IF t NOT LIKE 'ERR 42501 no consent%' THEN RAISE EXCEPTION 'FAIL saved without consent %', t; END IF; n := n + 1;
  INSERT INTO mymeal.consent_records (household_id, profile_id, action, version, recorded_by) VALUES (home, kid, 'given', 't', cust);
  t := pg_temp.run(ops, format($q$select mymeal.admin_save_member(%L, 'asked', '{"name":"TEST two","height_cm":120}', '{}', '{}', '{peanut}', '{kiwi}', '{0}', '{}', 'fruits_milk')::text$q$, kid));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL save member %', t; END IF; n := n + 1;
  j := pg_temp.run(ops, format($q$select mymeal.admin_reveal_member(%L, 'check')::text$q$, kid))::jsonb;
  IF (j->>'heightCm')::numeric <> 120 OR jsonb_array_length(j->'allergies') <> 2 OR j->'fasting'->0->>'weekday' <> '0' THEN RAISE EXCEPTION 'FAIL reveal %', j; END IF; n := n + 1;
  SELECT count(*) INTO c FROM mymeal.audit_log WHERE actor_id = ops AND action = 'reveal_health' AND subject_profile_id = kid;
  IF c <> 1 THEN RAISE EXCEPTION 'FAIL reveal not logged %', c; END IF; n := n + 1;

  t := pg_temp.run(ops, format($q$select mymeal.admin_remove_member(%L, 'moved')::text$q$, holder));
  IF t NOT LIKE 'ERR 23514%' THEN RAISE EXCEPTION 'FAIL removed the account holder %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format($q$select mymeal.admin_add_member(%L, 'TEST three')::text$q$, home));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL add member %', t; END IF; n := n + 1;
  t := pg_temp.run(ops, format($q$select mymeal.admin_remove_member(%L, 'moved')::text$q$, t::uuid));
  SELECT count(*) INTO c FROM mymeal.health_profiles WHERE household_id = home;
  IF t LIKE 'ERR%' OR c <> 2 THEN RAISE EXCEPTION 'FAIL remove member %', t; END IF; n := n + 1;

  t := pg_temp.run(ops, 'select mymeal.admin_team()::text');
  IF t NOT LIKE 'ERR 42501%' THEN RAISE EXCEPTION 'FAIL operations saw the team %', t; END IF; n := n + 1;
  j := pg_temp.run(boss, 'select mymeal.admin_team()::text')::jsonb;
  IF NOT j->'members' @> jsonb_build_array(jsonb_build_object('id', sup, 'role', 'support', 'active', true)) THEN RAISE EXCEPTION 'FAIL team %', j; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % assertions', n;
END $t$;

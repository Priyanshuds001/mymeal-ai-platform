-- The pantry and grocery list belong to the week in use, not to a later confirmed week. Needs migrations 0001..0092. Rolls back.
DO $t$
DECLARE
  n int := 0; t text; today date := mymeal.india_today();
  cust uuid := gen_random_uuid(); h uuid := gen_random_uuid(); this_week uuid := gen_random_uuid(); next_week uuid := gen_random_uuid(); ing text;
BEGIN
  CREATE FUNCTION pg_temp.run(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
  DECLARE res text;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN EXECUTE p_sql INTO res; res := coalesce(res, 'ok'); EXCEPTION WHEN OTHERS THEN res := 'ERR ' || SQLSTATE; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN res;
  END $f$;
  INSERT INTO auth.users (id, email) VALUES (cust, cust || '@t.test');
  INSERT INTO mymeal.users (id, role, full_name) VALUES (cust,'customer','Cust') ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO mymeal.households (id, owner_id, name, area) VALUES (h,cust,'MOCK home','Baner');
  INSERT INTO mymeal.meal_plans (id, household_id, start_date, end_date, status, engine_version, prompt_version) VALUES
    (this_week, h, today - 1, today + 5, 'confirmed', 'e1', 'p1'), (next_week, h, today + 6, today + 12, 'confirmed', 'e1', 'p1');
  SELECT id INTO ing FROM mymeal.ingredients ORDER BY id LIMIT 1;
  INSERT INTO mymeal.stock_levels (household_id, ingredient_id, level) VALUES (h, ing, 'low');

  t := pg_temp.run(cust, format('select mymeal.save_grocery_list(%L,%L,%L::jsonb)::text', h, this_week, '[]'));
  IF t LIKE 'ERR%' THEN RAISE EXCEPTION 'FAIL the list was not saved (%)', t; END IF;
  t := pg_temp.run(cust, format('select mymeal.add_pantry_to_list(%L)::text', h));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL a low item was not added to this week (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select mymeal.add_pantry_item_to_list(%L,%L)::text', h, ing));
  IF t <> '0' THEN RAISE EXCEPTION 'FAIL adding one item twice (%)', t; END IF; n := n + 1;
  t := pg_temp.run(cust, format('select count(*)::text from mymeal.my_grocery(%L)', h));
  IF t <> '1' THEN RAISE EXCEPTION 'FAIL the list shown is not this week''s (%)', t; END IF; n := n + 1;
  RAISE EXCEPTION 'PASSED % checks', n;
END $t$;

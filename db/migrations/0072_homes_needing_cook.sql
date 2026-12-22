-- The admin dashboard lists homes whose cook was suspended and has not been replaced yet.
-- Tested by db/tests/handoffs.test.sql.

do $$
declare d text := pg_get_functiondef('mymeal.admin_queue()'::regprocedure);
  n text;
begin
  n := replace(d, '''plansWaiting''', '''needNewCook'', case when v_ops then (select coalesce(jsonb_agg(jsonb_build_object(
        ''assignmentId'', a.id, ''householdId'', a.household_id, ''code'', mymeal.household_code(a.household_id)) order by a.start_date, a.id), ''[]'')
      from mymeal.assignments a
      where a.needs_replacement and a.cook_id is not null and a.status in (''requested'', ''accepted'', ''active'')
        and coalesce(a.end_date, ''infinity'') >= mymeal.india_today()
        and not exists (select 1 from mymeal.assignments r where r.household_id = a.household_id and r.id <> a.id and r.meals && a.meals
                        and r.cook_id <> a.cook_id and r.status in (''requested'', ''accepted'', ''active'') and r.start_date > a.start_date)) else ''[]''::jsonb end,
    ''plansWaiting''');
  if n = d then raise exception 'admin_queue was not changed'; end if;
  execute n;
end $$;

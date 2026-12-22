-- "Send list to cook" told the cook only how many items there were. It now names them. Tested inside db/tests/list_names.test.sql.
do $m$
declare d text := pg_get_functiondef('mymeal.send_list_to_cook(uuid)'::regprocedure); n text;
begin
  n := replace(d, $o$'Your customer has ' || v_n || ' grocery items ready.'$o$,
    $r$left('Your customer has ' || v_n || ' grocery items ready: ' || (
      select string_agg(g.name, ', ' order by g.name) from mymeal.grocery_items i
      join mymeal.grocery_lists l on l.id = i.list_id join mymeal.ingredients g on g.id = i.ingredient_id
      where i.household_id = p_household and i.state = 'ready' and l.plan_id = v_plan) || '.', 500)$r$);
  if n = d then raise exception 'send_list_to_cook was not changed'; end if;
  execute n;
end $m$;

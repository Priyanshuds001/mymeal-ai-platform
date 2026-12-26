-- MYAI-063. A past visit showed the address, door notes and allergies for a week, also to a cook who no longer works there.
-- A past day is now open only while the booking runs. Today's visits, and the days a cook covers, are as before.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;
select pg_temp.patch('mymeal.cook_visit(uuid)', 'or m.slot_date > mymeal.india_today() + 1 then',
  'or m.slot_date > mymeal.india_today() + 1
     or (m.slot_date < mymeal.india_today() and c.household_id not in (select mymeal.cook_households(array[''accepted'', ''active'']))) then');
select pg_temp.patch('mymeal.cook_today(date)', '  left join mymeal.recipes r on r.id = m.recipe_id;',
  '  left join mymeal.recipes r on r.id = m.recipe_id
  where v_day >= mymeal.india_today() or c.household_id in (select mymeal.cook_households(array[''accepted'', ''active'']));');
drop function pg_temp.patch(regprocedure, text, text);

-- MYAI-021: staff may write recipe lines and an ingredient's allergens directly. Meals already planned with them kept their old safety
-- check. Such a write now takes the check away from meals still to come, so the cook does not see them until they are checked again.
-- Only direct writes: the planner writes a new recipe before any meal uses it.
create function mymeal.hold_on_recipe_change() returns trigger
language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
declare v_recipes uuid[];
begin
  if tg_table_name = 'recipe_ingredients' then v_recipes := array[new.recipe_id];
  else v_recipes := array(select distinct recipe_id from mymeal.recipe_ingredients where ingredient_id = new.id);
  end if;
  update mymeal.meals set checked_at = null
    where recipe_id = any (v_recipes) and slot_date >= mymeal.india_today() and status in ('scheduled', 'cook_accepted');
  update mymeal.meal_plans p set open_unsafe_flags = greatest(open_unsafe_flags, 1)
    where status in ('confirmed', 'in_progress') and exists (select 1 from mymeal.meals m
      where m.plan_id = p.id and m.recipe_id = any (v_recipes) and m.checked_at is null and m.slot_date >= mymeal.india_today() and m.status in ('scheduled', 'cook_accepted'));
  return null;
end;
$$;
revoke all on function mymeal.hold_on_recipe_change() from public, anon, authenticated;
create trigger recipe_ingredients_direct_hold after insert or update on mymeal.recipe_ingredients
  for each row when (current_user = 'authenticated') execute function mymeal.hold_on_recipe_change();
create trigger ingredients_direct_hold after update of allergens, groups, upvas_allowed on mymeal.ingredients
  for each row when (current_user = 'authenticated') execute function mymeal.hold_on_recipe_change();

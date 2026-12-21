-- Spec 011 AC-PAN-03: the Pantry board has an "Add" button on every low or out row, besides the bulk "Add n items to groceries".
-- Same rules as add_pantry_to_list: the caller's own home, a confirmed week, the cook's latest check says low or out, adding twice adds once.
create function mymeal.add_pantry_item_to_list(p_household uuid, p_ingredient text) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_list uuid; v_level text; v_n integer;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select l.id into v_list from mymeal.grocery_lists l
    where l.household_id = p_household and l.plan_id = (select id from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1);
  if v_list is null then raise exception 'confirm your week to see the list' using errcode = 'check_violation', detail = 'plan_not_confirmed'; end if;
  select level into v_level from mymeal.stock_levels where household_id = p_household and ingredient_id = p_ingredient order by checked_at desc limit 1;
  if v_level is null or v_level not in ('finished', 'almost_gone', 'low') then
    raise exception 'that item is not low or out' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams, from_pantry)
    values (v_list, p_household, p_ingredient, 0, true)
    on conflict (list_id, ingredient_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function mymeal.add_pantry_item_to_list(uuid, text) from public, anon;
grant execute on function mymeal.add_pantry_item_to_list(uuid, text) to authenticated, service_role;

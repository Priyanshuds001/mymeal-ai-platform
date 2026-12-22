-- Board 69: the cook marks what is in the kitchen before cooking. Only for a home whose meal the cook holds today.
create function mymeal.cook_stock_check(p_meal uuid, p_levels jsonb) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_home uuid; r jsonb; v_level text; v_n integer := 0;
begin
  perform mymeal.cook_guard();
  select household_id into v_home from mymeal.cook_meals(auth.uid(), mymeal.india_today()) x where x.meal_id = p_meal;
  if v_home is null then raise exception 'this visit is not yours today' using errcode = 'insufficient_privilege'; end if;
  if jsonb_typeof(p_levels) is distinct from 'array' or jsonb_array_length(p_levels) > 100 then
    raise exception 'the check is not valid' using errcode = 'invalid_parameter_value';
  end if;
  for r in select * from jsonb_array_elements(p_levels) loop
    v_level := case r->>'level' when 'In stock' then 'full' when 'Low' then 'low' when 'Out' then 'finished' end;
    if v_level is null or not exists (select 1 from mymeal.ingredients where id = r->>'item') then
      raise exception 'the check is not valid' using errcode = 'invalid_parameter_value';
    end if;
    insert into mymeal.stock_levels (household_id, ingredient_id, level, checked_by) values (v_home, r->>'item', v_level, auth.uid());
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function mymeal.cook_stock_check(uuid, jsonb) from public, anon;
grant execute on function mymeal.cook_stock_check(uuid, jsonb) to authenticated, service_role;

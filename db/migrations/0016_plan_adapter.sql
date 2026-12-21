-- Spec 006 part 2b: what the Supabase plan adapter needs. Never edit applied migrations; this one is new.
-- 1. columns so a plan can be rebuilt from rows (nothing here is written by customers: plans and recipes are closed to them)
-- 2. save_generated_plan(): the whole generated plan in ONE transaction, service role only
-- 3. offer_swaps(): swap offers (recipe, ingredient lines, offer) in ONE transaction, service role only

alter table mymeal.recipes
  add column oil_level text not null default 'low' check (oil_level in ('low', 'regular')),
  add column spice text not null default 'medium' check (spice in ('mild', 'medium', 'hot')),
  add column packed boolean not null default false;

alter table mymeal.meal_plans
  add column defaults jsonb not null default '{}',
  add column skipped_members jsonb not null default '[]',
  add column reasons text[] not null default '{}',
  add column fasting jsonb not null default '[]';

-- one recipe with its ingredient lines, from a json object. Used by both functions below.
create function mymeal.insert_recipe(p jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v uuid;
  l jsonb;
begin
  insert into mymeal.recipes (name, method, prep_minutes, special_prep, oil_level, spice, packed, engine_version, prompt_version)
  values (p ->> 'name', p ->> 'method', nullif(p ->> 'prep_minutes', '')::integer, p ->> 'special_prep',
          coalesce(p ->> 'oil_level', 'low'), coalesce(p ->> 'spice', 'medium'), coalesce((p ->> 'packed')::boolean, false),
          p ->> 'engine_version', p ->> 'prompt_version')
  returning id into v;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    insert into mymeal.recipe_ingredients (recipe_id, ingredient_id, grams) values (v, l ->> 'ingredient_id', (l ->> 'grams')::numeric);
  end loop;
  return v;
end;
$$;

-- AC-PLN-40: the plan the safety core passed, saved all or nothing. The server stamps checked_at: every meal in the payload
-- already passed the safety core for exactly these eaters. Nobody signed in can call this.
create function mymeal.save_generated_plan(p jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_plan uuid;
  v_house uuid := (p ->> 'household_id')::uuid;
  m jsonb;
  e jsonb;
  v_recipe uuid;
  v_meal uuid;
  v_total numeric;
begin
  if not mymeal.is_service() then
    raise exception 'only the server saves a generated plan' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_array_length(coalesce(p -> 'meals', '[]'::jsonb)) = 0 then
    raise exception 'a plan needs at least one meal' using errcode = 'check_violation';
  end if;
  insert into mymeal.meal_plans (household_id, start_date, end_date, status, medical_flag, engine_version, prompt_version,
                                 defaults, skipped_members, reasons, fasting, open_unsafe_flags)
  values (v_house, (p ->> 'start_date')::date, (p ->> 'end_date')::date, coalesce(p ->> 'status', 'validated'),
          coalesce((p ->> 'medical_flag')::boolean, false), p ->> 'engine_version', p ->> 'prompt_version',
          coalesce(p -> 'defaults', '{}'::jsonb), coalesce(p -> 'skipped_members', '[]'::jsonb),
          coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'reasons', '[]'::jsonb))), '{}'),
          coalesce(p -> 'fasting', '[]'::jsonb), coalesce((p ->> 'open_unsafe_flags')::integer, 0))
  returning id into v_plan;

  for m in select * from jsonb_array_elements(p -> 'meals') loop
    v_recipe := mymeal.insert_recipe(m -> 'recipe');
    select coalesce(sum((x ->> 'portion')::numeric), 0) into v_total from jsonb_array_elements(coalesce(m -> 'eaters', '[]'::jsonb)) x;
    insert into mymeal.meals (plan_id, recipe_id, slot_date, slot, servings, engine_version, prompt_version, checked_at)
    values (v_plan, v_recipe, (m ->> 'slot_date')::date, m ->> 'slot', greatest(v_total, 1),
            m ->> 'engine_version', m ->> 'prompt_version', clock_timestamp())
    returning id into v_meal;
    for e in select * from jsonb_array_elements(coalesce(m -> 'eaters', '[]'::jsonb)) loop
      if not exists (select 1 from mymeal.health_profiles where id = (e ->> 'profile_id')::uuid and household_id = v_house) then
        raise exception 'a person in this plan is not in the household' using errcode = 'check_violation';
      end if;
      insert into mymeal.meal_eaters (meal_id, profile_id, portion) values (v_meal, (e ->> 'profile_id')::uuid, (e ->> 'portion')::numeric);
    end loop;
  end loop;
  return v_plan;
end;
$$;

-- AC-PLN-38: offers for one meal, each a recipe the safety core already passed. Returns the offer ids in order.
create function mymeal.offer_swaps(p_meal uuid, p_options jsonb) returns uuid[]
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  o jsonb;
  v_recipe uuid;
  v_offer uuid;
  v_ids uuid[] := '{}';
begin
  if not mymeal.is_service() then
    raise exception 'only the server offers swaps' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.meals where id = p_meal) then
    raise exception 'meal not found' using errcode = 'no_data_found';
  end if;
  for o in select * from jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) loop
    v_recipe := mymeal.insert_recipe(o -> 'recipe');
    insert into mymeal.swap_offers (meal_id, recipe_id, portions) values (p_meal, v_recipe, coalesce(o -> 'portions', '{}'::jsonb))
      returning id into v_offer;
    v_ids := v_ids || v_offer;
  end loop;
  return v_ids;
end;
$$;

revoke execute on function mymeal.insert_recipe(jsonb), mymeal.save_generated_plan(jsonb), mymeal.offer_swaps(uuid, jsonb) from public, anon, authenticated;
grant execute on function mymeal.insert_recipe(jsonb), mymeal.save_generated_plan(jsonb), mymeal.offer_swaps(uuid, jsonb) to service_role;

-- Spec 016 part D (AC-CKR-11): library dishes are checked on the server, and an unsafe one is refused when the log is saved.
-- Also: an allergy or "someone unwell" report from the meal log now reaches the safety log. Tested by db/tests/cook_dishes.test.sql.

create table mymeal.dish_checks (
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  dish text not null,
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  ok boolean not null,
  reason text,
  checked_at timestamptz not null default now(),
  primary key (meal_id, cook_id, dish, profile_id)
);
-- written and read only by the server; the save function reads it as its owner
alter table mymeal.dish_checks enable row level security;
revoke all on mymeal.dish_checks from public, anon, authenticated;
grant all on mymeal.dish_checks to service_role;

create or replace function mymeal.cook_save_log(p_client_id uuid, p_meal uuid, p_log jsonb) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals; c record; v_old mymeal.visit_logs; v_log uuid; r jsonb; v_dish text; v_recipe text; v_who jsonb; v_n integer; v_person uuid;
  v_ingredient text; v_level text; v_unchecked text[] := '{}'; v_not_saved text[] := '{}'; v_note text; v_type text; v_refused text; v_complaint uuid;
begin
  perform mymeal.cook_guard();
  if p_client_id is null or jsonb_typeof(p_log) is distinct from 'object' or pg_column_size(p_log) > 20000 then
    raise exception 'the log is not valid' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_old from mymeal.visit_logs where client_id = p_client_id;
  if found then
    if v_old.cook_id <> auth.uid() or v_old.meal_id <> p_meal then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
    return jsonb_build_object('status', 'saved', 'unchecked', to_jsonb(v_old.unchecked), 'stockNotSaved', '[]'::jsonb);
  end if;
  select * into m from mymeal.meals where id = p_meal for update;
  select * into c from mymeal.cook_meals(auth.uid(), m.slot_date) x where x.meal_id = p_meal;
  if c.meal_id is null or m.slot_date > mymeal.india_today() then raise exception 'this visit is not yours' using errcode = 'insufficient_privilege'; end if;
  if m.status = 'skipped' then raise exception 'this meal was skipped' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.meal_status_events e where e.meal_id = p_meal and e.status = 'preparing' and e.actor_id = auth.uid()) then
    raise exception 'start the meal first' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.visit_logs where meal_id = p_meal) then raise exception 'this meal is already logged' using errcode = 'unique_violation'; end if;
  if jsonb_typeof(coalesce(p_log->'made', '[]')) <> 'array' or jsonb_typeof(coalesce(p_log->'leftovers', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p_log->'stock', '[]')) <> 'array' or jsonb_typeof(coalesce(p_log->'tags', '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_log->'made', '[]')) > 40 or jsonb_array_length(coalesce(p_log->'leftovers', '[]')) > 40
     or jsonb_array_length(coalesce(p_log->'stock', '[]')) > 100 or char_length(coalesce(p_log->>'note', '')) > 500 then
    raise exception 'the log is not valid' using errcode = 'invalid_parameter_value';
  end if;
  select name into v_recipe from mymeal.recipes where id = m.recipe_id;

  -- AC-COOK-28, 29: a dish counts as checked if it was planned for these people or the server passed it for them
  for r in select * from jsonb_array_elements(coalesce(p_log->'made', '[]')) loop
    v_dish := btrim(coalesce(r->>'name', ''));
    if char_length(v_dish) not between 1 and 80 then raise exception 'the log is not valid' using errcode = 'invalid_parameter_value'; end if;
    -- a dish the server found unsafe for someone it was made for is refused; a cook cannot override it (AC-COOK-29)
    select d.reason into v_refused from mymeal.dish_checks d, jsonb_array_elements_text(coalesce(r->'for', '[]')) w
      where d.meal_id = p_meal and d.cook_id = auth.uid() and d.dish = lower(v_dish) and d.profile_id::text = w and not d.ok limit 1;
    if v_refused is not null then raise exception '% %', v_dish, v_refused using errcode = 'check_violation'; end if;
    -- checked: the planned dish for the people it was planned for, or a library dish the server passed today for each of them
    if (m.checked_at is null or lower(v_dish) is distinct from lower(v_recipe)
       or exists (select 1 from jsonb_array_elements_text(coalesce(r->'for', '[]')) w
                  where not exists (select 1 from mymeal.meal_eaters e where e.meal_id = p_meal and e.profile_id::text = w)))
       and (jsonb_array_length(coalesce(r->'for', '[]')) = 0
            or exists (select 1 from jsonb_array_elements_text(r->'for') w
                       where not exists (select 1 from mymeal.dish_checks d where d.meal_id = p_meal and d.cook_id = auth.uid()
                                         and d.dish = lower(v_dish) and d.profile_id::text = w and d.ok and d.checked_at > now() - interval '1 day'))) then
      v_unchecked := v_unchecked || v_dish;
    end if;
  end loop;

  insert into mymeal.visit_logs (client_id, meal_id, household_id, cook_id, log, unchecked)
  values (p_client_id, p_meal, c.household_id, auth.uid(), p_log, v_unchecked) returning id into v_log;

  for r in select * from jsonb_array_elements(coalesce(p_log->'leftovers', '[]')) loop
    v_who := coalesce(r->'by', '[]');
    v_n := jsonb_array_length(v_who);
    if v_n = 0 or coalesce((r->>'halves')::int, 0) not between 1 and 100 then raise exception 'say what was left and who left it' using errcode = 'invalid_parameter_value'; end if;
    for v_dish in select jsonb_array_elements_text(v_who) loop
      v_person := null;
      if v_dish <> 'unsure' then
        select id into v_person from mymeal.health_profiles where id::text = v_dish and household_id = c.household_id;
        if v_person is null then raise exception 'that person is not in this home' using errcode = 'invalid_parameter_value'; end if;
      end if;
      insert into mymeal.leftover_entries (log_id, household_id, meal_id, profile_id, dish, portion)
      values (v_log, c.household_id, p_meal, v_person, btrim(r->>'dish'), (r->>'halves')::numeric / 2 / v_n);
    end loop;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_log->'stock', '[]')) loop
    v_level := case r->>'level' when 'Finished' then 'finished' when 'Almost gone' then 'almost_gone' when 'Low' then 'low' when 'Half' then 'half' when 'Full' then 'full' end;
    if v_level is null then raise exception 'the log is not valid' using errcode = 'invalid_parameter_value'; end if;
    v_ingredient := null;
    select id into v_ingredient from mymeal.ingredients where id = r->>'item' or lower(name) = lower(btrim(r->>'item')) order by (id = r->>'item') desc limit 1;
    if v_ingredient is null then v_not_saved := v_not_saved || (r->>'item');
    else insert into mymeal.stock_levels (household_id, ingredient_id, level, checked_by) values (c.household_id, v_ingredient, v_level, auth.uid());
    end if;
  end loop;

  -- AC-COOK-32: these two tags are the only way a log alerts the admin team
  v_note := btrim(coalesce(p_log->>'note', ''));
  for v_dish in select jsonb_array_elements_text(coalesce(p_log->'tags', '[]')) loop
    if v_dish in ('Someone unwell', 'Complaint') then
      v_type := case when v_dish = 'Someone unwell' or v_note ~* 'allerg' then 'allergy_safety' else 'other' end;
      insert into mymeal.complaints (household_id, cook_id, type, detail)
      values (c.household_id, auth.uid(), v_type, left(v_dish || ' (from the meal log)' || case when v_note = '' then '' else ': ' || v_note end, 600))
      returning id into v_complaint;
      -- the insert trigger clears in_safety_log, so it is set afterwards
      if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_complaint; end if;
    end if;
  end loop;

  return jsonb_build_object('status', 'saved', 'unchecked', to_jsonb(v_unchecked), 'stockNotSaved', to_jsonb(v_not_saved));
end;
$$;

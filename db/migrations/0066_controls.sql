-- Spec 023: Accept, the note for the cook and the family's dish choice do what they say. Tested by db/tests/controls.test.sql.

-- ---------- Accept ----------
create table mymeal.meal_accepts (
  meal_id uuid primary key references mymeal.meals (id) on delete cascade,
  accepted_by uuid not null,
  accepted_at timestamptz not null default now()
);
alter table mymeal.meal_accepts enable row level security;
create policy meal_accepts_select on mymeal.meal_accepts for select to authenticated
  using (meal_id in (select m.id from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id where p.household_id in (select mymeal.my_households())));
revoke all on mymeal.meal_accepts from public, anon, authenticated;
grant select on mymeal.meal_accepts to authenticated;
grant all on mymeal.meal_accepts to service_role;

create function mymeal.accept_meal(p_meal uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not exists (select 1 from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
                 where m.id = p_meal and m.status <> 'skipped' and p.status <> 'rejected' and p.household_id in (select mymeal.my_households())) then
    raise exception 'meal not found' using errcode = 'insufficient_privilege';
  end if;
  insert into mymeal.meal_accepts (meal_id, accepted_by) values (p_meal, auth.uid()) on conflict (meal_id) do nothing;
end;
$$;

-- a changed dish is not the one that was kept, and the dishes offered to the family no longer fit (AC-ACP-02, AC-CHO-04)
create function mymeal.dish_changed() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  delete from mymeal.meal_accepts where meal_id = new.id;
  if coalesce(current_setting('mymeal.choosing', true), '') <> 'on' then
    delete from mymeal.menu_options where meal_id = new.id;
    delete from mymeal.family_choices where meal_id = new.id;
  end if;
  return new;
end;
$$;
create trigger meals_dish_changed after update of recipe_id on mymeal.meals
  for each row when (old.recipe_id is distinct from new.recipe_id) execute function mymeal.dish_changed();

-- ---------- the note for the cook ----------
alter table mymeal.household_preferences add column cook_note text check (char_length(cook_note) <= 200);

create function mymeal.set_cook_note(p_household uuid, p_note text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 200 then raise exception 'a note is at most 200 characters' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.household_preferences (household_id, cook_note) values (p_household, nullif(btrim(coalesce(p_note, '')), ''))
    on conflict (household_id) do update set cook_note = excluded.cook_note;
end;
$$;

create function mymeal.my_cook_note(p_household uuid) returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select cook_note from mymeal.household_preferences where household_id = p_household and p_household in (select mymeal.my_households())
$$;

-- what a cook may read: the note, only while the home's switch is on (on unless turned off)
create function mymeal.note_for_cook(p_household uuid) returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select cook_note from mymeal.household_preferences where household_id = p_household
    and coalesce((select is_on from mymeal.privacy_choices where household_id = p_household and choice = 'share_notes' order by seq desc limit 1), true)
$$;

do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('mymeal.cook_visit(uuid)'::regprocedure);
  n := replace(d, '''avoid'', mymeal.avoid_list(h.id),', '''avoid'', mymeal.avoid_list(h.id), ''note'', mymeal.note_for_cook(h.id),');
  if n = d then raise exception 'cook_visit was not changed'; end if;
  execute n;
  d := pg_get_functiondef('mymeal.export_my_data(uuid)'::regprocedure);
  n := replace(d, '''whatsapp'', h.whatsapp,', '''whatsapp'', h.whatsapp, ''noteForCook'', (select cook_note from mymeal.household_preferences where household_id = h.id),');
  if n = d then raise exception 'export_my_data was not changed'; end if;
  execute n;
end;
$m$;

-- ---------- does this home have a cook to tell ----------
create function mymeal.has_cook(p_household uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select p_household in (select mymeal.my_households())
    and exists (select 1 from mymeal.assignments where household_id = p_household and cook_id is not null and status in ('accepted', 'active'))
$$;

-- ---------- the family's dish choice ----------
-- each pick keeps the dish, portions, eaters and the moment the safety rules passed it
alter table mymeal.menu_options add column picks jsonb not null default '[]';

create function mymeal.admin_choice_meals(p_household uuid) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('mealId', m.id, 'planId', p.id, 'day', m.slot_date, 'slot', m.slot, 'dish', r.name,
      'sent', o.options, 'chosen', c.option) order by m.slot_date, array_position(array['breakfast', 'lunch', 'snack', 'dinner'], m.slot)), '[]')
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id and p.household_id = p_household and p.status in ('confirmed', 'in_progress') and not p.medical_flag
    join mymeal.recipes r on r.id = m.recipe_id
    left join mymeal.menu_options o on o.meal_id = m.id
    left join mymeal.family_choices c on c.meal_id = m.id
    where m.status = 'scheduled' and m.slot_date <= mymeal.india_today() + 7 and mymeal.before_cutoff(m.slot_date));
end;
$$;

create function mymeal.admin_send_dish_choices(p_meal uuid, p_offers uuid[]) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; p mymeal.meal_plans; v_eaters jsonb; v_current jsonb; v_picks jsonb; v_names text[];
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  select * into m from mymeal.meals where id = p_meal for update;
  if not found then raise exception 'choose a meal' using errcode = 'no_data_found'; end if;
  select * into p from mymeal.meal_plans where id = m.plan_id;
  if m.status <> 'scheduled' or p.status not in ('confirmed', 'in_progress') or p.medical_flag or not mymeal.before_cutoff(m.slot_date) then
    raise exception 'choose a meal that can still be changed' using errcode = 'check_violation';
  end if;
  if coalesce(cardinality(p_offers), 0) not between 1 and 2 then raise exception 'choose one or two other dishes' using errcode = 'invalid_parameter_value'; end if;
  if (select count(*) from mymeal.swap_offers where id = any(p_offers) and meal_id = p_meal and used_at is null and expires_at >= now()) <> cardinality(p_offers) then
    raise exception 'choose new dishes: these have expired' using errcode = 'check_violation';
  end if;
  select coalesce(jsonb_object_agg(profile_id, portion), '{}') into v_eaters from mymeal.meal_eaters where meal_id = p_meal;
  select jsonb_build_object('name', name, 'recipeId', id, 'portions', v_eaters, 'checkedAt', coalesce(m.checked_at, m.created_at)) into v_current
    from mymeal.recipes where id = m.recipe_id;
  select jsonb_agg(jsonb_build_object('name', r.name, 'recipeId', r.id, 'portions', o.portions, 'checkedAt', o.created_at) order by array_position(p_offers, o.id))
    into v_picks from mymeal.swap_offers o join mymeal.recipes r on r.id = o.recipe_id where o.id = any(p_offers);
  v_picks := jsonb_build_array(v_current) || v_picks;
  v_names := array(select x ->> 'name' from jsonb_array_elements(v_picks) x);
  if (select count(distinct x) from unnest(v_names) x) <> cardinality(v_names) then raise exception 'choose dishes that are different' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.menu_options (meal_id, options, picks) values (p_meal, v_names, v_picks)
    on conflict (meal_id) do update set options = excluded.options, picks = excluded.picks, sent_at = now();
  delete from mymeal.family_choices where meal_id = p_meal;
  perform mymeal.audit_billing('dish_choices_sent', p.household_id);
end;
$$;

-- AC-CHO-02, 03: the choice changes the meal, or says why it cannot
create or replace function mymeal.family_choose(p_token text, p_meal uuid, p_option text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links; m mymeal.meals; p mymeal.meal_plans; v_pick jsonb; v_eaters uuid[]; v_old text; k text;
begin
  l := mymeal._link(p_token, 'choose');
  select * into m from mymeal.meals where id = p_meal for update;
  select * into p from mymeal.meal_plans where id = m.plan_id and household_id = l.household_id;
  if not found then raise exception 'this link is not working' using errcode = 'no_data_found'; end if;
  if m.status not in ('scheduled', 'cook_accepted') then raise exception 'the cook has started this meal' using errcode = 'check_violation'; end if;
  select x into v_pick from mymeal.menu_options o, jsonb_array_elements(o.picks) x where o.meal_id = p_meal and x ->> 'name' = p_option;
  if v_pick is null then raise exception 'choose one of the options' using errcode = 'invalid_parameter_value'; end if;
  v_eaters := array(select profile_id from mymeal.meal_eaters where meal_id = p_meal);
  if m.status <> 'scheduled' or p.status not in ('confirmed', 'in_progress') or p.medical_flag or not mymeal.before_cutoff(m.slot_date)
     or cardinality(v_eaters) = 0
     or (select count(*) from jsonb_object_keys(v_pick -> 'portions') j where j::uuid = any(v_eaters)) <> cardinality(v_eaters)
     or exists (select 1 from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id
                where e.meal_id = p_meal and (hp.health_changed_at > (v_pick ->> 'checkedAt')::timestamptz or not mymeal.has_consent(hp.id))) then
    raise exception 'this choice has closed' using errcode = 'object_not_in_prerequisite_state';
  end if;
  insert into mymeal.family_choices (meal_id, option) values (p_meal, p_option)
    on conflict (meal_id) do update set option = excluded.option, chosen_at = now();
  if m.recipe_id is distinct from (v_pick ->> 'recipeId')::uuid then
    select name into v_old from mymeal.recipes where id = m.recipe_id;
    perform set_config('mymeal.choosing', 'on', true);
    update mymeal.meals set recipe_id = (v_pick ->> 'recipeId')::uuid, checked_at = (v_pick ->> 'checkedAt')::timestamptz, changed_after_confirm = true where id = p_meal;
    perform set_config('mymeal.choosing', 'off', true);
    for k in select jsonb_object_keys(v_pick -> 'portions') loop
      update mymeal.meal_eaters set portion = (v_pick -> 'portions' ->> k)::numeric where meal_id = p_meal and profile_id = k::uuid;
    end loop;
    insert into mymeal.meal_swaps (household_id, plan_id, meal_id, kind, old_name, new_name, profile_ids)
      values (p.household_id, p.id, p_meal, 'swap', v_old, p_option, v_eaters);
    perform mymeal.touch_plan_after_change(p.id);
    perform mymeal.notify_cook(p.household_id, 'The family chose ' || p_option || ' for a coming meal');
  end if;
end;
$$;

revoke all on function mymeal.accept_meal(uuid), mymeal.dish_changed(), mymeal.set_cook_note(uuid, text), mymeal.my_cook_note(uuid),
  mymeal.note_for_cook(uuid), mymeal.has_cook(uuid), mymeal.admin_choice_meals(uuid), mymeal.admin_send_dish_choices(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function mymeal.accept_meal(uuid), mymeal.set_cook_note(uuid, text), mymeal.my_cook_note(uuid), mymeal.has_cook(uuid),
  mymeal.admin_choice_meals(uuid), mymeal.admin_send_dish_choices(uuid, uuid[]) to authenticated;

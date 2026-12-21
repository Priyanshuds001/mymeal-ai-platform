-- 0031: fixes from the database review of 0030 (spec 011). 0030 is applied and is not edited.
-- 1  A reaction report always gets through: the open-report cap now applies only to non-safety reports, safety reports have a looser daily guard
-- 2  A late YES (swap used or expired) is still recorded, so the provider stops retrying
-- 3  A swap is refused if the home's allergies, diet or conditions changed after the server checked it
-- 4  Lock order is item then swap everywhere, and an item has at most one live proposal
-- 5  A swap cannot land on an unavailable item, a ready item goes back to "to buy", and a swap to the same ingredient is refused
-- 6  A family link stops working when the owner is switched off; making a new link no longer re-enables a link staff switched off
-- 9-13  smaller checks (stock check cook, list-to-cook throttle, one live WhatsApp message per swap, menu option checks, choice race)
-- 14 a wider reaction word list, shared by both complaint paths

-- ---------- indexes ----------
create unique index grocery_swaps_one_proposed on mymeal.grocery_swaps (item_id) where status = 'proposed';
create index on mymeal.whatsapp_messages (swap_id);
create index on mymeal.whatsapp_messages (sent_by);
create index on mymeal.stock_levels (checked_by);
create index on mymeal.family_links (created_by);

alter table mymeal.grocery_swaps add column safety_fp text;

-- ---------- reaction words (one list for both paths) ----------
create or replace function mymeal.looks_like_reaction(p_text text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_text, '') ~* '\m(peanuts?|nuts?|tree nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|soya|sesame|mustard|reaction|rash|itch(y|ing)?|khujli|vomit(ed|ing)?|ulti|threw up|throw(ing)? up|puke|puking|sick|nausea|nauseous|diarrh(o)?ea|loose motions?|ill|fever|allerg(y|ic|ies)|swelling|swollen|hives|breath(ing|e)?|anaphyla\w*|dizzy|faint(ed|ing)?|unconscious|chok(e|ed|ing)|blood|poison(ed|ing)?|stale|rotten|spoilt|spoiled|expired|insect|worm|glass|hospital|doctor|ambulance|throat|tongue|stomach)\M'
$$;

-- the home's safety picture: changes when an allergy, diet, condition, pregnancy or feeding status changes
create function mymeal._safety_fp(p_household uuid) returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select md5(coalesce(string_agg(x, '|' order by x), '')) from (
    select concat_ws(',', h.id, h.diet, h.pregnant, h.breastfeeding, h.conditions::text, h.unmapped_conditions::text) as x
      from mymeal.health_profiles h where h.household_id = p_household
    union all
    select concat_ws(',', a.profile_id, a.allergen, a.severity, a.confirmed)
      from mymeal.allergies a join mymeal.health_profiles h on h.id = a.profile_id where h.household_id = p_household
  ) t
$$;

-- ---------- complaints: classify first, safety is never refused by the cap ----------
create or replace function mymeal.raise_complaint(p_household uuid, p_category text, p_meal text, p_detail text) returns bigint
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_detail text := btrim(coalesce(p_detail, ''));
  v_type text;
  v_id uuid;
  v_ticket bigint;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  v_type := case p_category
    when 'late_meal' then 'late_or_missed' when 'quality' then 'food_quality' when 'portion' then 'food_quality'
    when 'hygiene' then 'cook_behaviour' when 'allergy' then 'allergy_safety' when 'billing' then 'billing' when 'other' then 'other'
    else null end;
  if v_type is null then raise exception 'choose what it is about' using errcode = 'invalid_parameter_value', detail = 'category'; end if;
  if char_length(v_detail) < 10 or char_length(v_detail) > 1000 then
    raise exception 'say what happened in 10 to 1000 characters' using errcode = 'invalid_parameter_value', detail = 'detail';
  end if;
  if char_length(coalesce(p_meal, '')) > 80 then raise exception 'meal name is too long' using errcode = 'invalid_parameter_value', detail = 'meal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('complaint' || p_household::text, 0));
  if mymeal.looks_like_reaction(v_detail) then v_type := 'allergy_safety'; end if;
  if v_type = 'allergy_safety' then
    if (select count(*) from mymeal.complaints where household_id = p_household and type = 'allergy_safety' and opened_at > now() - interval '1 day') >= 20 then
      raise exception 'too many safety reports today, please call us' using errcode = 'check_violation', detail = 'too_many_today';
    end if;
  elsif (select count(*) from mymeal.complaints where household_id = p_household and status = 'open' and type <> 'allergy_safety') >= 5 then
    raise exception 'you have several open complaints already' using errcode = 'check_violation', detail = 'too_many_open';
  end if;
  insert into mymeal.complaints (household_id, type, detail, category, meal_label, opened_by)
    values (p_household, v_type, v_detail, p_category, nullif(btrim(coalesce(p_meal, '')), ''), auth.uid())
    returning id, ticket_no into v_id, v_ticket;
  if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_id; end if;
  return v_ticket;
end;
$$;

create or replace function mymeal.family_report(p_token text, p_category text, p_meal text, p_detail text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links; v_type text; v_cat text; v_detail text := btrim(coalesce(p_detail, '')); v_id uuid;
begin
  l := mymeal._link(p_token, 'report');
  v_type := case p_category when 'late' then 'late_or_missed' when 'quality' then 'food_quality' when 'missing' then 'food_quality' when 'other' then 'other' else null end;
  v_cat := case p_category when 'late' then 'late_meal' when 'quality' then 'quality' when 'missing' then 'quality' when 'other' then 'other' else null end;
  if v_type is null then raise exception 'choose what happened' using errcode = 'invalid_parameter_value', detail = 'category'; end if;
  if char_length(v_detail) < 10 or char_length(v_detail) > 1000 then raise exception 'say what happened in 10 to 1000 characters' using errcode = 'invalid_parameter_value', detail = 'detail'; end if;
  perform pg_advisory_xact_lock(hashtextextended('complaint' || l.household_id::text, 0));
  if mymeal.looks_like_reaction(v_detail) then v_type := 'allergy_safety'; v_cat := 'allergy'; end if;
  if v_type = 'allergy_safety' then
    if (select count(*) from mymeal.complaints where household_id = l.household_id and type = 'allergy_safety' and opened_at > now() - interval '1 day') >= 20 then
      raise exception 'too many safety reports today, please call us' using errcode = 'check_violation', detail = 'too_many_today';
    end if;
  elsif (select count(*) from mymeal.complaints where household_id = l.household_id and status = 'open' and type <> 'allergy_safety') >= 5
     or (select count(*) from mymeal.complaints where household_id = l.household_id and source = 'family_link' and type <> 'allergy_safety' and opened_at > now() - interval '1 day') >= 5 then
    raise exception 'there are several open reports already' using errcode = 'check_violation', detail = 'too_many_open';
  end if;
  insert into mymeal.complaints (household_id, type, detail, category, meal_label, source)
    values (l.household_id, v_type, v_detail, v_cat, left(nullif(btrim(coalesce(p_meal, '')), ''), 80), 'family_link') returning id into v_id;
  if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_id; end if;
end;
$$;

-- ---------- swaps ----------
create or replace function mymeal.propose_grocery_swap(p_item uuid, p_to text, p_grams numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v mymeal.grocery_items; v_id uuid;
begin
  if not mymeal.is_service() then raise exception 'only the server proposes a swap' using errcode = 'insufficient_privilege'; end if;
  select * into v from mymeal.grocery_items where id = p_item for update;
  if not found or v.state <> 'unavailable' then raise exception 'the item is not marked unavailable' using errcode = 'check_violation'; end if;
  if p_to = v.ingredient_id then raise exception 'a swap needs a different ingredient' using errcode = 'check_violation'; end if;
  update mymeal.grocery_swaps set status = 'expired' where item_id = p_item and status = 'proposed';
  insert into mymeal.grocery_swaps (household_id, item_id, to_ingredient, grams, reason, safety_fp)
    values (v.household_id, p_item, p_to, p_grams, p_reason, mymeal._safety_fp(v.household_id)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function mymeal._apply_swap(p_swap uuid, p_household uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.grocery_swaps; v mymeal.grocery_items; v_item uuid; v_target text;
begin
  select item_id into v_item from mymeal.grocery_swaps where id = p_swap and household_id = p_household;
  if v_item is null then raise exception 'swap not found' using errcode = 'insufficient_privilege'; end if;
  select * into v from mymeal.grocery_items where id = v_item for update;          -- item first, then swap (same order everywhere)
  select * into s from mymeal.grocery_swaps where id = p_swap for update;
  if s.status <> 'proposed' or s.expires_at <= now() then raise exception 'this swap is no longer available' using errcode = 'check_violation'; end if;
  if v.state <> 'unavailable' then raise exception 'the item is not marked unavailable' using errcode = 'check_violation'; end if;
  if s.safety_fp is distinct from mymeal._safety_fp(p_household) then
    raise exception 'health details changed, so this swap needs checking again' using errcode = 'check_violation', detail = 'safety_changed';
  end if;
  select state into v_target from mymeal.grocery_items where list_id = v.list_id and ingredient_id = s.to_ingredient for update;
  if v_target = 'unavailable' then raise exception 'the replacement is unavailable too' using errcode = 'check_violation'; end if;
  update mymeal.grocery_items set state = 'swapped', updated_at = now() where id = v.id;
  insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams) values (v.list_id, v.household_id, s.to_ingredient, s.grams)
    on conflict (list_id, ingredient_id) do update set grams = mymeal.grocery_items.grams + excluded.grams,
      state = case when mymeal.grocery_items.state in ('swapped', 'ready') then 'to_buy' else mymeal.grocery_items.state end, updated_at = now();
  update mymeal.grocery_swaps set status = 'used', used_at = now() where id = s.id;
  insert into mymeal.audit_log (actor_id, actor_role, subject_household_id, action, reason)
    values (auth.uid(), (select coalesce(admin_role, role) from mymeal.users where id = auth.uid()), p_household, 'grocery_swap_used', v.ingredient_id || ' -> ' || s.to_ingredient);
end;
$$;

-- the answer is always kept; a swap that is gone is simply not applied (so the provider stops retrying)
create or replace function mymeal.record_whatsapp_answer(p_message uuid, p_answer text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.whatsapp_messages;
begin
  if not mymeal.is_service() then raise exception 'only the server records an answer' using errcode = 'insufficient_privilege'; end if;
  if p_answer not in ('yes', 'no') then return; end if;
  select * into m from mymeal.whatsapp_messages where id = p_message for update;
  if not found or m.answer is not null then return; end if;
  update mymeal.whatsapp_messages set answer = p_answer, status = 'answered', answered_at = now() where id = m.id;
  if m.swap_id is null then return; end if;
  if p_answer = 'no' then
    update mymeal.grocery_swaps set status = 'expired' where id = m.swap_id and status = 'proposed';
  else
    begin
      perform mymeal._apply_swap(m.swap_id, m.household_id);
    exception when check_violation then
      null;     -- used, expired, item changed or health details changed: nothing is applied, the answer stays recorded
    end;
  end if;
end;
$$;

create or replace function mymeal.queue_whatsapp(p_swap uuid, p_body text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.grocery_swaps; v_id uuid;
begin
  if not mymeal.can('whatsapp') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  select * into s from mymeal.grocery_swaps where id = p_swap and status = 'proposed' and expires_at > now();
  if not found then raise exception 'this swap is no longer available' using errcode = 'check_violation'; end if;
  if exists (select 1 from mymeal.whatsapp_messages where swap_id = p_swap and answer is null) then
    raise exception 'a message for this swap is already waiting' using errcode = 'check_violation', detail = 'already_queued';
  end if;
  insert into mymeal.whatsapp_messages (household_id, swap_id, body, sent_by) values (s.household_id, s.id, p_body, auth.uid()) returning id into v_id;
  insert into mymeal.notifications (user_id, message) select owner_id, p_body from mymeal.households where id = s.household_id;
  perform mymeal.audit_billing('whatsapp_queued', s.household_id);
  return v_id;
end;
$$;

create or replace function mymeal.unavailable_items()
returns table (item_id uuid, household_id uuid, family_name text, ingredient text, grams numeric, swap_id uuid, swap_name text, swap_grams numeric, answer text)
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('whatsapp') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return query
    select i.id, i.household_id, h.name, g.name, i.grams, s.id, sg.name, s.grams,
           (select m.answer from mymeal.whatsapp_messages m where m.swap_id = s.id order by m.created_at desc limit 1)
    from mymeal.grocery_items i
    join mymeal.grocery_lists l on l.id = i.list_id
    join mymeal.meal_plans p on p.id = l.plan_id and p.status in ('confirmed', 'in_progress')
    join mymeal.households h on h.id = i.household_id
    join mymeal.ingredients g on g.id = i.ingredient_id
    left join mymeal.grocery_swaps s on s.item_id = i.id and s.status = 'proposed' and s.expires_at > now()
    left join mymeal.ingredients sg on sg.id = s.to_ingredient
    where i.state = 'unavailable'
    order by h.name, g.name;
end;
$$;

-- ---------- family link ----------
create or replace function mymeal._link(p_token text, p_ability text) returns mymeal.family_links
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links;
begin
  select f.* into l from mymeal.family_links f
    join mymeal.households h on h.id = f.household_id
    join mymeal.users u on u.id = h.owner_id
    where f.token_hash = sha256(convert_to(coalesce(p_token, ''), 'utf8')) and f.active and f.expires_at > now() and u.active;
  if not found or not (case p_ability when 'view' then l.can_view when 'choose' then l.can_choose when 'rate' then l.can_rate when 'report' then l.can_report when 'message' then l.can_message else false end) then
    raise exception 'this link is not working' using errcode = 'no_data_found';
  end if;
  return l;
end;
$$;

-- a new token no longer switches a link back on: staff turn it on with set_family_link
create or replace function mymeal.make_family_link(p_household uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from mymeal.households where id = p_household) then raise exception 'home not found' using errcode = 'no_data_found'; end if;
  insert into mymeal.family_links (household_id, token_hash, expires_at, created_by)
    values (p_household, sha256(convert_to(v_token, 'utf8')), now() + interval '90 days', auth.uid())
    on conflict (household_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at, created_by = excluded.created_by;
  perform mymeal.audit_billing('family_link_made', p_household, 'new token; the old one stopped working');
  return v_token;
end;
$$;

create or replace function mymeal.set_family_link(p_household uuid, p_active boolean, p_view boolean, p_choose boolean, p_rate boolean, p_report boolean, p_message boolean, p_renew boolean default false) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  update mymeal.family_links set active = p_active, can_view = p_view, can_choose = p_choose, can_rate = p_rate, can_report = p_report, can_message = p_message,
    expires_at = case when p_renew then now() + interval '90 days' else expires_at end where household_id = p_household;
  if not found then raise exception 'there is no family link' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_billing('family_link_changed', p_household,
    format('on=%s view=%s choose=%s rate=%s report=%s message=%s renew=%s', p_active, p_view, p_choose, p_rate, p_report, p_message, p_renew));
end;
$$;

create or replace function mymeal.send_menu_options(p_meal uuid, p_options text[]) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_status text; o text;
begin
  if not mymeal.is_service() then raise exception 'only the server sends menu options' using errcode = 'insufficient_privilege'; end if;
  select status into v_status from mymeal.meals where id = p_meal;
  if v_status is null or v_status not in ('scheduled', 'cook_accepted') then raise exception 'this meal cannot take a choice now' using errcode = 'check_violation'; end if;
  if p_options is null or cardinality(p_options) not between 2 and 4 then raise exception 'send 2 to 4 options' using errcode = 'invalid_parameter_value'; end if;
  foreach o in array p_options loop
    if o is null or char_length(btrim(o)) not between 1 and 120 then raise exception 'each option needs 1 to 120 characters' using errcode = 'invalid_parameter_value'; end if;
  end loop;
  if (select count(distinct btrim(x)) from unnest(p_options) x) <> cardinality(p_options) then raise exception 'options must be different' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.menu_options (meal_id, options) values (p_meal, p_options)
    on conflict (meal_id) do update set options = excluded.options, sent_at = now();
  delete from mymeal.family_choices where meal_id = p_meal;
end;
$$;

create or replace function mymeal.family_choose(p_token text, p_meal uuid, p_option text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links; v_status text;
begin
  l := mymeal._link(p_token, 'choose');
  select m.status into v_status from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id where m.id = p_meal and p.household_id = l.household_id for share of m;
  if v_status is null then raise exception 'this link is not working' using errcode = 'no_data_found'; end if;
  if v_status not in ('scheduled', 'cook_accepted') then raise exception 'the cook has started this meal' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.menu_options where meal_id = p_meal and p_option = any (options)) then
    raise exception 'choose one of the options' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.family_choices (meal_id, option) values (p_meal, p_option)
    on conflict (meal_id) do update set option = excluded.option, chosen_at = now();
end;
$$;

-- ---------- groceries and Pantry ----------
create or replace function mymeal.record_stock_check(p_household uuid, p_cook uuid, p_levels jsonb) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r jsonb; v_n integer := 0;
begin
  if not mymeal.is_service() then raise exception 'only the server records a stock check' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from mymeal.assignments where household_id = p_household and cook_id = p_cook and status in ('accepted', 'active')) then
    raise exception 'this cook is not assigned to the home' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_levels) <> 'array' or jsonb_array_length(p_levels) > 100 then raise exception 'the check is not valid' using errcode = 'invalid_parameter_value'; end if;
  for r in select * from jsonb_array_elements(p_levels) loop
    insert into mymeal.stock_levels (household_id, ingredient_id, level, left_text, checked_by)
      values (p_household, r->>'ingredient_id', r->>'level', nullif(r->>'left', ''), p_cook);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function mymeal.send_list_to_cook(p_household uuid) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_n integer; v_plan uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select id into v_plan from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1;
  if exists (select 1 from mymeal.grocery_lists where household_id = p_household and plan_id = v_plan and sent_to_cook_at > now() - interval '5 minutes') then
    raise exception 'you just sent the list, try again in a few minutes' using errcode = 'check_violation', detail = 'sent_recently';
  end if;
  select count(*) into v_n from mymeal.grocery_items i join mymeal.grocery_lists l on l.id = i.list_id
    where i.household_id = p_household and i.state = 'ready' and l.plan_id = v_plan;
  if v_n = 0 then return 0; end if;
  perform mymeal.notify_cook(p_household, 'Your customer has ' || v_n || ' grocery items ready.');
  update mymeal.grocery_lists set sent_to_cook_at = now() where household_id = p_household and plan_id = v_plan;
  return v_n;
end;
$$;

create or replace function mymeal.save_grocery_list(p_household uuid, p_plan uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_list uuid; r jsonb;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.meal_plans where id = p_plan and household_id = p_household and status in ('confirmed', 'in_progress')) then
    raise exception 'confirm your week to see the list' using errcode = 'check_violation', detail = 'plan_not_confirmed';
  end if;
  if coalesce(jsonb_typeof(p_items), '') <> 'array' or jsonb_array_length(p_items) > 150 then
    raise exception 'the list is not valid' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('grocery' || p_plan::text, 0));
  insert into mymeal.grocery_lists (household_id, plan_id) values (p_household, p_plan)
    on conflict (plan_id) do update set plan_id = excluded.plan_id returning id into v_list;
  for r in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from mymeal.ingredients where id = r->>'ingredient_id') then
      raise exception 'unknown ingredient' using errcode = 'invalid_parameter_value';
    end if;
    insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams)
      values (v_list, p_household, r->>'ingredient_id', least(greatest((r->>'grams')::numeric, 0), 100000))
      on conflict (list_id, ingredient_id) do update set grams = excluded.grams, updated_at = now()
      where mymeal.grocery_items.state = 'to_buy' and not mymeal.grocery_items.from_pantry;
  end loop;
  return v_list;
end;
$$;

-- the new internal helper is not callable by customers; the server-only functions keep their grants
revoke all on function mymeal._safety_fp(uuid) from public, anon, authenticated;
grant execute on function mymeal._safety_fp(uuid) to service_role;

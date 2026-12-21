-- 0030: spec 011 part 2. The grocery list, the safe-swap proposal, the Pantry's stock checks, the family link, menu choices and the message outbox.
-- Customers use these tables only through the functions below (no table grants). The family link has no sign-in, so its functions are for the service role
-- only: the server checks the link and calls them. The safety check of a swap is done by the server (the safety core, 001) before it writes a proposal.

-- ---------- tables ----------
create table mymeal.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  plan_id uuid not null references mymeal.meal_plans (id) on delete cascade,
  sent_to_cook_at timestamptz,
  created_at timestamptz not null default now(),
  unique (plan_id)
);
create index on mymeal.grocery_lists (household_id);

create table mymeal.grocery_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references mymeal.grocery_lists (id) on delete cascade,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  ingredient_id text not null references mymeal.ingredients (id),
  grams numeric not null default 0 check (grams >= 0 and grams <= 100000),
  state text not null default 'to_buy' check (state in ('to_buy', 'ready', 'unavailable', 'swapped')),
  from_pantry boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (list_id, ingredient_id)
);
create index on mymeal.grocery_items (household_id);

create table mymeal.grocery_swaps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  item_id uuid not null references mymeal.grocery_items (id) on delete cascade,
  to_ingredient text not null references mymeal.ingredients (id),
  grams numeric not null check (grams > 0 and grams <= 100000),
  reason text not null check (char_length(reason) <= 200),
  status text not null default 'proposed' check (status in ('proposed', 'used', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 day',
  used_at timestamptz
);
create index on mymeal.grocery_swaps (item_id);
create index on mymeal.grocery_swaps (household_id, status);

create table mymeal.stock_levels (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  ingredient_id text not null references mymeal.ingredients (id),
  level text not null check (level in ('finished', 'almost_gone', 'low', 'half', 'full')),
  left_text text check (char_length(left_text) <= 40),
  checked_at timestamptz not null default now(),
  checked_by uuid references mymeal.users (id) on delete set null
);
create index on mymeal.stock_levels (household_id, ingredient_id, checked_at desc);

create table mymeal.family_links (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null unique references mymeal.households (id) on delete cascade,
  token_hash bytea not null unique,                       -- only the hash is kept; the token is shown once
  active boolean not null default true,
  can_view boolean not null default true,
  can_choose boolean not null default true,
  can_rate boolean not null default true,
  can_report boolean not null default true,
  can_message boolean not null default true,
  expires_at timestamptz not null,
  created_by uuid references mymeal.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table mymeal.menu_options (
  meal_id uuid primary key references mymeal.meals (id) on delete cascade,
  options text[] not null check (cardinality(options) between 2 and 4),
  sent_at timestamptz not null default now()
);

create table mymeal.family_choices (
  meal_id uuid primary key references mymeal.meals (id) on delete cascade,
  option text not null check (char_length(option) <= 120),
  chosen_at timestamptz not null default now()
);

create table mymeal.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  swap_id uuid references mymeal.grocery_swaps (id) on delete set null,
  body text not null check (char_length(body) between 1 and 500),
  status text not null default 'not_connected' check (status in ('not_connected', 'sent', 'answered')),
  answer text check (answer in ('yes', 'no')),
  sent_by uuid references mymeal.users (id) on delete set null,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index on mymeal.whatsapp_messages (household_id, created_at desc);

alter table mymeal.complaints add column source text not null default 'customer' check (source in ('customer', 'family_link'));

-- ---------- row-level security: nothing is read or written directly by a customer ----------
do $$
declare t text;
begin
  foreach t in array array['grocery_lists', 'grocery_items', 'grocery_swaps', 'stock_levels', 'family_links', 'menu_options', 'family_choices', 'whatsapp_messages'] loop
    execute format('alter table mymeal.%I enable row level security', t);
    execute format('create policy active_only on mymeal.%I as restrictive for all to authenticated using ((select mymeal.is_active()))', t);
    execute format('revoke all on mymeal.%I from public, anon, authenticated', t);
    execute format('grant all on mymeal.%I to service_role', t);
  end loop;
end $$;

-- ---------- the reaction words, one list for the family report (the customer path keeps its own copy in 0029) ----------
create function mymeal.looks_like_reaction(p_text text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_text, '') ~* '\m(peanuts?|nuts?|tree nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|soya|sesame|mustard|reaction|rash|itch(y|ing)?|vomit(ed|ing)?|threw up|throw(ing)? up|puke|puking|sick|nausea|nauseous|diarrh(o)?ea|ill|allerg(y|ic|ies)|swelling|swollen|hives|breath(ing|e)?|anaphyla\w*|dizzy|faint(ed|ing)?|poison(ed|ing)?|hospital|doctor|ambulance|throat|tongue|stomach)\M'
$$;

-- ---------- the customer's grocery list (AC-GRO-01 to 05) ----------
create function mymeal.save_grocery_list(p_household uuid, p_plan uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_list uuid; r jsonb;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.meal_plans where id = p_plan and household_id = p_household and status in ('confirmed', 'in_progress')) then
    raise exception 'confirm your week to see the list' using errcode = 'check_violation', detail = 'plan_not_confirmed';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 150 then
    raise exception 'the list is not valid' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('grocery' || p_plan::text, 0));
  insert into mymeal.grocery_lists (household_id, plan_id) values (p_household, p_plan)
    on conflict (plan_id) do update set plan_id = excluded.plan_id returning id into v_list;
  for r in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from mymeal.ingredients where id = r->>'ingredient_id') then
      raise exception 'unknown ingredient' using errcode = 'invalid_parameter_value';
    end if;
    -- a changed plan updates the amount of an item still to buy; an item already bought or marked is never taken back
    insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams)
      values (v_list, p_household, r->>'ingredient_id', least(greatest((r->>'grams')::numeric, 0), 100000))
      on conflict (list_id, ingredient_id) do update set grams = excluded.grams, updated_at = now()
      where mymeal.grocery_items.state = 'to_buy' and not mymeal.grocery_items.from_pantry;
  end loop;
  return v_list;
end;
$$;

create function mymeal.my_grocery(p_household uuid)
returns table (item_id uuid, ingredient_id text, name text, grams numeric, state text, from_pantry boolean, swap_id uuid, swap_name text, swap_grams numeric, swap_reason text, sent_to_cook_at timestamptz)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select i.id, i.ingredient_id, g.name, i.grams, i.state, i.from_pantry, s.id, sg.name, s.grams, s.reason, l.sent_to_cook_at
  from mymeal.grocery_items i
  join mymeal.grocery_lists l on l.id = i.list_id
  join mymeal.ingredients g on g.id = i.ingredient_id
  left join mymeal.grocery_swaps s on s.item_id = i.id and s.status = 'proposed' and s.expires_at > now()
  left join mymeal.ingredients sg on sg.id = s.to_ingredient
  where i.household_id = p_household and p_household in (select mymeal.my_households())
    and l.plan_id = (select id from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1)
  order by g.name
$$;

create function mymeal.set_item_state(p_item uuid, p_action text) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v mymeal.grocery_items; v_to text;
begin
  select * into v from mymeal.grocery_items where id = p_item for update;
  if not found or v.household_id not in (select mymeal.my_households()) then
    raise exception 'item not found' using errcode = 'insufficient_privilege';
  end if;
  v_to := case
    when v.state = 'to_buy' and p_action = 'mark_ready' then 'ready'
    when v.state = 'to_buy' and p_action = 'mark_unavailable' then 'unavailable'
    when v.state = 'ready' and p_action = 'undo' then 'to_buy'
    when v.state = 'ready' and p_action = 'mark_unavailable' then 'unavailable'
    when v.state = 'unavailable' and p_action = 'keep' then 'to_buy'
    else null end;
  if v_to is null then raise exception 'that change is not allowed' using errcode = 'check_violation'; end if;
  update mymeal.grocery_items set state = v_to, updated_at = now() where id = p_item;
  update mymeal.grocery_swaps set status = 'expired' where item_id = p_item and status = 'proposed' and v_to <> 'unavailable';
  return v_to;
end;
$$;

-- ---------- the safe swap (AC-UNA-01 to 04, 07) ----------
-- the server runs the safety core against every eater, then writes the proposal; nothing here decides safety
create function mymeal.propose_grocery_swap(p_item uuid, p_to text, p_grams numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v mymeal.grocery_items; v_id uuid;
begin
  if not mymeal.is_service() then raise exception 'only the server proposes a swap' using errcode = 'insufficient_privilege'; end if;
  select * into v from mymeal.grocery_items where id = p_item for update;
  if not found or v.state <> 'unavailable' then raise exception 'the item is not marked unavailable' using errcode = 'check_violation'; end if;
  update mymeal.grocery_swaps set status = 'expired' where item_id = p_item and status = 'proposed';
  insert into mymeal.grocery_swaps (household_id, item_id, to_ingredient, grams, reason) values (v.household_id, p_item, p_to, p_grams, p_reason) returning id into v_id;
  return v_id;
end;
$$;

create function mymeal._apply_swap(p_swap uuid, p_household uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.grocery_swaps; v mymeal.grocery_items;
begin
  select * into s from mymeal.grocery_swaps where id = p_swap and household_id = p_household for update;
  if not found then raise exception 'swap not found' using errcode = 'insufficient_privilege'; end if;
  if s.status <> 'proposed' or s.expires_at <= now() then raise exception 'this swap is no longer available' using errcode = 'check_violation'; end if;
  select * into v from mymeal.grocery_items where id = s.item_id for update;
  if v.state <> 'unavailable' then raise exception 'the item is not marked unavailable' using errcode = 'check_violation'; end if;
  update mymeal.grocery_items set state = 'swapped', updated_at = now() where id = v.id;
  insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams) values (v.list_id, v.household_id, s.to_ingredient, s.grams)
    on conflict (list_id, ingredient_id) do update set grams = mymeal.grocery_items.grams + excluded.grams,
      state = case when mymeal.grocery_items.state = 'swapped' then 'to_buy' else mymeal.grocery_items.state end, updated_at = now();
  update mymeal.grocery_swaps set status = 'used', used_at = now() where id = s.id;
  insert into mymeal.audit_log (actor_id, actor_role, subject_household_id, action, reason)
    values (auth.uid(), (select coalesce(admin_role, role) from mymeal.users where id = auth.uid()), p_household, 'grocery_swap_used', v.ingredient_id || ' -> ' || s.to_ingredient);
end;
$$;

create function mymeal.apply_grocery_swap(p_swap uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_hh uuid;
begin
  select household_id into v_hh from mymeal.grocery_swaps where id = p_swap;
  if v_hh is null or v_hh not in (select mymeal.my_households()) then
    raise exception 'swap not found' using errcode = 'insufficient_privilege';
  end if;
  perform mymeal._apply_swap(p_swap, v_hh);
end;
$$;

create function mymeal.send_list_to_cook(p_household uuid) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_n integer;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select count(*) into v_n from mymeal.grocery_items i join mymeal.grocery_lists l on l.id = i.list_id
    where i.household_id = p_household and i.state = 'ready' and l.plan_id = (select id from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1);
  perform mymeal.notify_cook(p_household, 'Your customer has ' || v_n || ' grocery items ready.');
  update mymeal.grocery_lists set sent_to_cook_at = now() where household_id = p_household
    and plan_id = (select id from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1);
  return v_n;
end;
$$;

-- ---------- the Pantry (AC-PAN-01 to 03) ----------
create function mymeal.record_stock_check(p_household uuid, p_cook uuid, p_levels jsonb) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r jsonb; v_n integer := 0;
begin
  if not mymeal.is_service() then raise exception 'only the server records a stock check' using errcode = 'insufficient_privilege'; end if;
  if jsonb_typeof(p_levels) <> 'array' or jsonb_array_length(p_levels) > 100 then raise exception 'the check is not valid' using errcode = 'invalid_parameter_value'; end if;
  for r in select * from jsonb_array_elements(p_levels) loop
    insert into mymeal.stock_levels (household_id, ingredient_id, level, left_text, checked_by)
      values (p_household, r->>'ingredient_id', r->>'level', nullif(r->>'left', ''), p_cook);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create function mymeal.my_pantry(p_household uuid)
returns table (ingredient_id text, name text, level text, left_text text, checked_at timestamptz, checked_by_name text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select distinct on (s.ingredient_id) s.ingredient_id, g.name, s.level, s.left_text, s.checked_at, split_part(coalesce(u.full_name, ''), ' ', 1)
  from mymeal.stock_levels s
  join mymeal.ingredients g on g.id = s.ingredient_id
  left join mymeal.users u on u.id = s.checked_by
  where s.household_id = p_household and p_household in (select mymeal.my_households())
  order by s.ingredient_id, s.checked_at desc
$$;

create function mymeal.add_pantry_to_list(p_household uuid) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_list uuid; v_n integer;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select l.id into v_list from mymeal.grocery_lists l
    where l.household_id = p_household and l.plan_id = (select id from mymeal.meal_plans where household_id = p_household and status in ('confirmed', 'in_progress') order by start_date desc limit 1);
  if v_list is null then raise exception 'confirm your week to see the list' using errcode = 'check_violation', detail = 'plan_not_confirmed'; end if;
  with latest as (
    select distinct on (ingredient_id) ingredient_id, level from mymeal.stock_levels where household_id = p_household order by ingredient_id, checked_at desc
  ), ins as (
    insert into mymeal.grocery_items (list_id, household_id, ingredient_id, grams, from_pantry)
      select v_list, p_household, ingredient_id, 0, true from latest where level in ('finished', 'almost_gone', 'low')
      on conflict (list_id, ingredient_id) do nothing returning 1
  ) select count(*) into v_n from ins;                        -- adding twice adds once
  return v_n;
end;
$$;

-- ---------- the family link (AC-FAM-01, 02, 07, 08) ----------
create function mymeal.make_family_link(p_household uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from mymeal.households where id = p_household) then raise exception 'home not found' using errcode = 'no_data_found'; end if;
  insert into mymeal.family_links (household_id, token_hash, expires_at, created_by)
    values (p_household, sha256(convert_to(v_token, 'utf8')), now() + interval '90 days', auth.uid())
    on conflict (household_id) do update set token_hash = excluded.token_hash, active = true, expires_at = excluded.expires_at, created_by = excluded.created_by;
  perform mymeal.audit_billing('family_link_made', p_household);   -- a new token makes the old link stop at once
  return v_token;
end;
$$;

create function mymeal.set_family_link(p_household uuid, p_active boolean, p_view boolean, p_choose boolean, p_rate boolean, p_report boolean, p_message boolean, p_renew boolean default false) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  update mymeal.family_links set active = p_active, can_view = p_view, can_choose = p_choose, can_rate = p_rate, can_report = p_report, can_message = p_message,
    expires_at = case when p_renew then now() + interval '90 days' else expires_at end where household_id = p_household;
  if not found then raise exception 'there is no family link' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_billing('family_link_changed', p_household);
end;
$$;

-- the one check every family function starts with: the same answer for a wrong, an off and an expired link
create function mymeal._link(p_token text, p_ability text) returns mymeal.family_links
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links;
begin
  select * into l from mymeal.family_links where token_hash = sha256(convert_to(coalesce(p_token, ''), 'utf8')) and active and expires_at > now();
  if not found or not (case p_ability when 'view' then l.can_view when 'choose' then l.can_choose when 'rate' then l.can_rate when 'report' then l.can_report when 'message' then l.can_message else false end) then
    raise exception 'this link is not working' using errcode = 'no_data_found';
  end if;
  return l;
end;
$$;

-- only what a family may see: the day, the slot, the dish, a status word and the cook's first name (AC-FAM-03)
create function mymeal.family_meals(p_token text)
returns table (meal_id uuid, slot_date date, slot text, dish text, status_word text, cook_first text, options text[], chosen text)
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links;
begin
  l := mymeal._link(p_token, 'view');
  return query
    select m.id, m.slot_date, m.slot, r.name,
           case when m.status in ('served', 'confirmed_eaten', 'partially_eaten') then 'Served' when m.status = 'skipped' then 'Skipped' else 'Upcoming' end,
           (select split_part(coalesce(u.full_name, ''), ' ', 1) from mymeal.assignments a join mymeal.users u on u.id = a.cook_id
              where a.household_id = l.household_id and a.status in ('accepted', 'active') limit 1),
           case when l.can_choose then o.options end, case when l.can_choose then c.option end
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id and p.household_id = l.household_id and p.status in ('confirmed', 'in_progress', 'completed')
    left join mymeal.recipes r on r.id = m.recipe_id
    left join mymeal.menu_options o on o.meal_id = m.id
    left join mymeal.family_choices c on c.meal_id = m.id
    where m.slot_date between mymeal.india_today() - 1 and mymeal.india_today() + 7
    order by m.slot_date, array_position(array['breakfast', 'lunch', 'dinner', 'snack'], m.slot);
end;
$$;

create function mymeal.send_menu_options(p_meal uuid, p_options text[]) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'only the server sends menu options' using errcode = 'insufficient_privilege'; end if;
  insert into mymeal.menu_options (meal_id, options) values (p_meal, p_options)
    on conflict (meal_id) do update set options = excluded.options, sent_at = now();
  delete from mymeal.family_choices where meal_id = p_meal;
end;
$$;

create function mymeal.family_choose(p_token text, p_meal uuid, p_option text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links; v_status text;
begin
  l := mymeal._link(p_token, 'choose');
  select m.status into v_status from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id where m.id = p_meal and p.household_id = l.household_id;
  if v_status is null then raise exception 'this link is not working' using errcode = 'no_data_found'; end if;
  if v_status not in ('scheduled', 'cook_accepted') then raise exception 'the cook has started this meal' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.menu_options where meal_id = p_meal and p_option = any (options)) then
    raise exception 'choose one of the options' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.family_choices (meal_id, option) values (p_meal, p_option)
    on conflict (meal_id) do update set option = excluded.option, chosen_at = now();   -- a second choice replaces the first until the cook starts
end;
$$;

create function mymeal.family_report(p_token text, p_category text, p_meal text, p_detail text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.family_links; v_type text; v_detail text := btrim(coalesce(p_detail, '')); v_id uuid;
begin
  l := mymeal._link(p_token, 'report');
  v_type := case p_category when 'late' then 'late_or_missed' when 'quality' then 'food_quality' when 'missing' then 'food_quality' when 'other' then 'other' else null end;
  if v_type is null then raise exception 'choose what happened' using errcode = 'invalid_parameter_value', detail = 'category'; end if;
  if char_length(v_detail) < 10 or char_length(v_detail) > 1000 then raise exception 'say what happened in 10 to 1000 characters' using errcode = 'invalid_parameter_value', detail = 'detail'; end if;
  perform pg_advisory_xact_lock(hashtextextended('complaint' || l.household_id::text, 0));
  if (select count(*) from mymeal.complaints where household_id = l.household_id and status = 'open') >= 5 then
    raise exception 'there are several open reports already' using errcode = 'check_violation', detail = 'too_many_open';
  end if;
  if mymeal.looks_like_reaction(v_detail) then v_type := 'allergy_safety'; end if;
  insert into mymeal.complaints (household_id, type, detail, meal_label, source) values (l.household_id, v_type, v_detail, left(nullif(btrim(coalesce(p_meal, '')), ''), 80), 'family_link') returning id into v_id;
  if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_id; end if;
end;
$$;

-- ---------- Unavailable items and the message (AC-UNA-06 to 08) ----------
create function mymeal.unavailable_items()
returns table (item_id uuid, household_id uuid, family_name text, ingredient text, grams numeric, swap_id uuid, swap_name text, swap_grams numeric, answer text)
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('whatsapp') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return query
    select i.id, i.household_id, h.name, g.name, i.grams, s.id, sg.name, s.grams,
           (select m.answer from mymeal.whatsapp_messages m where m.swap_id = s.id order by m.created_at desc limit 1)
    from mymeal.grocery_items i
    join mymeal.households h on h.id = i.household_id
    join mymeal.ingredients g on g.id = i.ingredient_id
    left join mymeal.grocery_swaps s on s.item_id = i.id and s.status = 'proposed' and s.expires_at > now()
    left join mymeal.ingredients sg on sg.id = s.to_ingredient
    where i.state = 'unavailable'
    order by h.name, g.name;
end;
$$;

-- until a provider is connected the message is kept as "not_connected" and the owner gets the same words in the app
create function mymeal.queue_whatsapp(p_swap uuid, p_body text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.grocery_swaps; v_id uuid;
begin
  if not mymeal.can('whatsapp') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  select * into s from mymeal.grocery_swaps where id = p_swap and status = 'proposed' and expires_at > now();
  if not found then raise exception 'this swap is no longer available' using errcode = 'check_violation'; end if;
  insert into mymeal.whatsapp_messages (household_id, swap_id, body, sent_by) values (s.household_id, s.id, p_body, auth.uid()) returning id into v_id;
  insert into mymeal.notifications (user_id, message) select owner_id, p_body from mymeal.households where id = s.household_id;
  perform mymeal.audit_billing('whatsapp_queued', s.household_id);
  return v_id;
end;
$$;

-- a YES or NO from the home's own number, checked by the server's webhook before it calls this
create function mymeal.record_whatsapp_answer(p_message uuid, p_answer text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.whatsapp_messages;
begin
  if not mymeal.is_service() then raise exception 'only the server records an answer' using errcode = 'insufficient_privilege'; end if;
  if p_answer not in ('yes', 'no') then return; end if;
  select * into m from mymeal.whatsapp_messages where id = p_message for update;
  if not found or m.answer is not null then return; end if;     -- a second reply changes nothing
  update mymeal.whatsapp_messages set answer = p_answer, status = 'answered', answered_at = now() where id = m.id;
  if p_answer = 'yes' and m.swap_id is not null then perform mymeal._apply_swap(m.swap_id, m.household_id); end if;
end;
$$;

-- ---------- who may call what ----------
revoke all on function
  mymeal.looks_like_reaction(text), mymeal.save_grocery_list(uuid, uuid, jsonb), mymeal.my_grocery(uuid), mymeal.set_item_state(uuid, text),
  mymeal.propose_grocery_swap(uuid, text, numeric, text), mymeal._apply_swap(uuid, uuid), mymeal.apply_grocery_swap(uuid), mymeal.send_list_to_cook(uuid),
  mymeal.record_stock_check(uuid, uuid, jsonb), mymeal.my_pantry(uuid), mymeal.add_pantry_to_list(uuid),
  mymeal.make_family_link(uuid), mymeal.set_family_link(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean), mymeal._link(text, text),
  mymeal.family_meals(text), mymeal.send_menu_options(uuid, text[]), mymeal.family_choose(text, uuid, text), mymeal.family_report(text, text, text, text),
  mymeal.unavailable_items(), mymeal.queue_whatsapp(uuid, text), mymeal.record_whatsapp_answer(uuid, text)
  from public, anon, authenticated;
grant execute on function
  mymeal.save_grocery_list(uuid, uuid, jsonb), mymeal.my_grocery(uuid), mymeal.set_item_state(uuid, text), mymeal.apply_grocery_swap(uuid), mymeal.send_list_to_cook(uuid),
  mymeal.my_pantry(uuid), mymeal.add_pantry_to_list(uuid),
  mymeal.make_family_link(uuid), mymeal.set_family_link(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean), mymeal.unavailable_items(), mymeal.queue_whatsapp(uuid, text)
  to authenticated;
grant execute on function
  mymeal.propose_grocery_swap(uuid, text, numeric, text), mymeal.record_stock_check(uuid, uuid, jsonb), mymeal.family_meals(text), mymeal.send_menu_options(uuid, text[]),
  mymeal.family_choose(text, uuid, text), mymeal.family_report(text, text, text, text), mymeal.record_whatsapp_answer(uuid, text), mymeal._link(text, text), mymeal._apply_swap(uuid, uuid), mymeal.looks_like_reaction(text)
  to service_role;

-- Spec 006 part 1: plan review (swap, portions, skip, pause, confirm, dietitian review). Never edit applied migrations; this one is new.
-- Customers no longer write plans or meals directly. Everything goes through the functions below, which check the cut-off,
-- consent and the dietitian gate in the database, so a modified app cannot skip them.

-- ---------- columns ----------
alter table mymeal.meal_plans
  add column last_change_at timestamptz,
  add column confirmed_at timestamptz,
  add column confirmed_by uuid references mymeal.users (id);

alter table mymeal.meals
  add column skip_reason text check (skip_reason in ('skipped', 'paused')),
  add column checked_at timestamptz,                         -- set by the server when the safety core passed this exact meal (AC-PLN-20)
  add column changed_after_confirm boolean not null default false,
  add check ((status = 'skipped') = (skip_reason is not null));

-- who eats each meal, and how much (the plan generator, running as the server, writes these)
create table mymeal.meal_eaters (
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  portion numeric not null check (portion between 0.5 and 2),   -- same limits as lib/ai/generate-plan.ts
  primary key (meal_id, profile_id)
);
create index on mymeal.meal_eaters (profile_id);

-- a pause is a date range; meals inside it are skipped by pause_service()
create table mymeal.service_pauses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_by uuid references mymeal.users (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (end_date >= start_date and end_date - start_date < 30)   -- at most 30 days (AC-PLN-16)
);
create index on mymeal.service_pauses (household_id);

-- evidence of every swap and portion change. No foreign keys, so removing a person or a meal never removes the record.
create table mymeal.meal_swaps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  plan_id uuid not null,
  meal_id uuid not null,
  kind text not null check (kind in ('swap', 'portion')),
  old_name text,
  new_name text,
  profile_ids uuid[] not null default '{}',
  actor_id uuid,
  engine_version text,
  prompt_version text,
  created_at timestamptz not null default now()
);
create index on mymeal.meal_swaps (household_id);
create index on mymeal.meal_swaps (plan_id);
create trigger meal_swaps_append_only before update or delete on mymeal.meal_swaps
  for each row execute function mymeal.forbid_change();
create trigger meal_swaps_no_truncate before truncate on mymeal.meal_swaps
  for each statement execute function mymeal.forbid_change();
create trigger meal_swaps_stamp before insert on mymeal.meal_swaps
  for each row execute function mymeal.stamp_evidence();

-- A swap is a dish the server has already checked with the safety core. The server writes an offer; the customer picks it.
-- The database never accepts a recipe the customer names themselves.
create table mymeal.swap_offers (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  recipe_id uuid not null references mymeal.recipes (id),
  portions jsonb not null default '{}',                       -- profile id -> portion, computed by the server
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  used_at timestamptz
);
create index on mymeal.swap_offers (meal_id);
create index on mymeal.swap_offers (recipe_id);

-- ---------- helpers ----------
-- AC-PLN-14: 6 pm India time the evening before the meal's date
create function mymeal.before_cutoff(p_date date) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select now() < (((p_date - 1)::timestamp + time '18:00') at time zone 'Asia/Kolkata')
$$;

create function mymeal.notify_cook(p_household uuid, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  insert into mymeal.notifications (user_id, message)
  select distinct cook_id, p_message from mymeal.assignments
  where household_id = p_household and cook_id is not null and status in ('accepted', 'active')
$$;

-- ---------- the dietitian gate: an approval goes stale after a later change (AC-PLN-22, 23) ----------
create or replace function mymeal.gate_plan_status() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_latest text;
  v_at timestamptz;
begin
  if new.medical_flag
     and new.status in ('confirmed', 'in_progress', 'completed')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select decision, created_at into v_latest, v_at from mymeal.dietitian_reviews
      where plan_id = new.id order by created_at desc limit 1;
    if v_latest is distinct from 'approved' or (new.last_change_at is not null and v_at < new.last_change_at) then
      raise exception 'a medically flagged plan needs a current dietitian approval before it can be %', new.status
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

-- a reviewer cannot review their own household, and a note is needed unless approving (AC-PLN-28, 29)
create function mymeal.check_review() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if exists (select 1 from mymeal.meal_plans p join mymeal.households h on h.id = p.household_id
             where p.id = new.plan_id and h.owner_id = new.reviewer_id) then
    raise exception 'a reviewer cannot review their own household' using errcode = 'insufficient_privilege';
  end if;
  if new.decision <> 'approved' and btrim(coalesce(new.notes, '')) = '' then
    raise exception 'a note is needed unless the plan is approved' using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;
create trigger dietitian_reviews_check before insert on mymeal.dietitian_reviews
  for each row execute function mymeal.check_review();

create function mymeal.close_rejected_plan() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.decision = 'rejected' then
    update mymeal.meal_plans set status = 'rejected' where id = new.plan_id and status <> 'rejected';
  end if;
  return new;
end;
$$;
create trigger dietitian_reviews_close after insert on mymeal.dietitian_reviews
  for each row execute function mymeal.close_rejected_plan();

-- ---------- direct writes to plans and meals are closed ----------
-- signed-in people may only move a meal's status (the cook flow, spec 008), and never into or out of "skipped"
create function mymeal.guard_meal_writes() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user <> 'authenticated' then return coalesce(new, old); end if;   -- the functions below and the server
  if tg_op <> 'UPDATE' then
    raise exception 'meals are changed through the plan review functions' using errcode = 'insufficient_privilege';
  end if;
  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'only the status of a meal can be changed directly' using errcode = 'insufficient_privilege';
  end if;
  if new.status is distinct from old.status and (old.status = 'skipped' or new.status = 'skipped') then
    raise exception 'a skipped meal cannot be moved, and a meal is skipped only by its household' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger meals_guard before insert or update or delete on mymeal.meals
  for each row execute function mymeal.guard_meal_writes();

drop policy meals_owner_write on mymeal.meals;
drop policy plans_write on mymeal.meal_plans;
create policy plans_write on mymeal.meal_plans for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));

-- a cook sees a plan only after it is confirmed; support reads no plan content (AC-PLN-21, 33)
drop policy plans_select on mymeal.meal_plans;
create policy plans_select on mymeal.meal_plans for select to authenticated
  using (household_id in (select mymeal.my_households())
         or mymeal.is_admin(array['super_admin', 'operations', 'ai_quality'])
         or mymeal.my_role() = 'dietitian'
         or (household_id in (select mymeal.cook_households(array['requested', 'accepted', 'active']))
             and status in ('confirmed', 'in_progress', 'completed')));
drop policy meals_cook_update on mymeal.meals;
create policy meals_cook_update on mymeal.meals for update to authenticated
  using (plan_id in (select id from mymeal.meal_plans
                     where household_id in (select mymeal.cook_households(array['accepted', 'active']))
                       and status in ('confirmed', 'in_progress', 'completed')))
  with check (plan_id in (select id from mymeal.meal_plans
                          where household_id in (select mymeal.cook_households(array['accepted', 'active']))
                            and status in ('confirmed', 'in_progress', 'completed')));

-- ---------- the plan review functions (all for the household owner) ----------
create function mymeal.plan_for_owner(p_plan uuid) returns mymeal.meal_plans
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v mymeal.meal_plans;
begin
  select * into v from mymeal.meal_plans where id = p_plan for update;
  if not found then raise exception 'plan not found' using errcode = 'no_data_found'; end if;
  if v.household_id not in (select mymeal.my_households()) then
    raise exception 'not your plan' using errcode = 'insufficient_privilege';
  end if;
  return v;
end;
$$;

-- AC-PLN-20, 21, 25: confirm the week. Safe to repeat.
create function mymeal.confirm_plan(p_plan uuid) returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v mymeal.meal_plans;
begin
  v := mymeal.plan_for_owner(p_plan);
  if v.status in ('confirmed', 'in_progress', 'completed') then return false; end if;
  if v.status not in ('validated', 'pending_dietitian_review') then
    raise exception 'a plan that is % cannot be confirmed', v.status using errcode = 'check_violation';
  end if;
  if not exists (select 1 from mymeal.meals where plan_id = p_plan and status <> 'skipped') then
    raise exception 'there are no meals to confirm' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals where plan_id = p_plan and status <> 'skipped' and checked_at is null) then
    raise exception 'a meal has not passed the safety checks' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meal_eaters e join mymeal.meals m on m.id = e.meal_id
             where m.plan_id = p_plan and m.status <> 'skipped' and not mymeal.has_consent(e.profile_id)) then
    raise exception 'someone in this plan has not given consent to use health data' using errcode = 'check_violation';
  end if;
  update mymeal.meal_plans set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = p_plan;   -- the dietitian gate runs here
  return true;
end;
$$;

-- AC-PLN-15: skip one meal before its cut-off
create function mymeal.skip_meal(p_meal uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
begin
  select * into m from mymeal.meals where id = p_meal for update;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if v.status = 'rejected' then raise exception 'this plan is closed' using errcode = 'check_violation'; end if;
  if m.status = 'skipped' then raise exception 'already skipped' using errcode = 'check_violation'; end if;
  if m.status <> 'scheduled' then raise exception 'this meal is already under way' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  update mymeal.meals set status = 'skipped', skip_reason = 'skipped' where id = p_meal;
  perform mymeal.notify_cook(v.household_id, 'A meal on ' || m.slot_date || ' was skipped');
end;
$$;

-- AC-PLN-16, 18: pause service for a date range; returns how many meals were skipped
create function mymeal.pause_service(p_household uuid, p_start date, p_end date) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  n integer;
begin
  if p_household not in (select mymeal.my_households()) then
    raise exception 'not your household' using errcode = 'insufficient_privilege';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'the end date is before the start date' using errcode = 'invalid_parameter_value';
  end if;
  if p_start < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'a pause cannot start in the past' using errcode = 'invalid_parameter_value';
  end if;
  if p_end - p_start >= 30 then raise exception 'a pause is at most 30 days' using errcode = 'invalid_parameter_value'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_household::text, 1));
  if exists (select 1 from mymeal.service_pauses where household_id = p_household and cancelled_at is null
             and start_date <= p_end and end_date >= p_start) then
    raise exception 'this overlaps another pause' using errcode = 'check_violation';
  end if;
  insert into mymeal.service_pauses (household_id, start_date, end_date, created_by) values (p_household, p_start, p_end, auth.uid());
  update mymeal.meals set status = 'skipped', skip_reason = 'paused'
    where status = 'scheduled' and slot_date between p_start and p_end and mymeal.before_cutoff(slot_date)
      and plan_id in (select id from mymeal.meal_plans where household_id = p_household and status <> 'rejected');
  get diagnostics n = row_count;
  if n > 0 then perform mymeal.notify_cook(p_household, 'Service is paused from ' || p_start || ' to ' || p_end); end if;
  return n;
end;
$$;

-- AC-PLN-17: shorten a pause (give the new last day) or cancel it (null). Only meals skipped by this pause, before their cut-off,
-- whose eaters all still have consent, come back.
create function mymeal.end_pause(p_pause uuid, p_new_end date default null) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  p mymeal.service_pauses;
  v_from date;
  n integer;
begin
  select * into p from mymeal.service_pauses where id = p_pause for update;
  if not found then raise exception 'pause not found' using errcode = 'no_data_found'; end if;
  if p.household_id not in (select mymeal.my_households()) then
    raise exception 'not your pause' using errcode = 'insufficient_privilege';
  end if;
  if p.cancelled_at is not null then raise exception 'this pause is already cancelled' using errcode = 'check_violation'; end if;
  if p_new_end is null then
    update mymeal.service_pauses set cancelled_at = now() where id = p_pause;
    v_from := p.start_date;
  else
    if p_new_end < p.start_date or p_new_end >= p.end_date then
      raise exception 'the new last day must be inside the pause' using errcode = 'invalid_parameter_value';
    end if;
    update mymeal.service_pauses set end_date = p_new_end where id = p_pause;
    v_from := p_new_end + 1;
  end if;
  update mymeal.meals m set status = 'scheduled', skip_reason = null
    where m.skip_reason = 'paused' and m.status = 'skipped' and m.slot_date between v_from and p.end_date
      and mymeal.before_cutoff(m.slot_date)
      and m.plan_id in (select id from mymeal.meal_plans where household_id = p.household_id)
      and not exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id and not mymeal.has_consent(e.profile_id));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- shared by choose_swap and set_portion: a change that adds or alters food makes an earlier approval stale (AC-PLN-23)
create function mymeal.touch_plan_after_change(p_plan uuid) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  update mymeal.meal_plans
    set last_change_at = now(),
        status = case when medical_flag and status <> 'rejected' then 'pending_dietitian_review' else status end
    where id = p_plan
$$;

-- AC-PLN-10, 11: pick an offered swap. The recipe comes from a server-written offer, never from the caller.
create function mymeal.choose_swap(p_offer uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  o mymeal.swap_offers;
  m mymeal.meals;
  v mymeal.meal_plans;
  v_old text;
  v_new text;
  k text;
begin
  select * into o from mymeal.swap_offers where id = p_offer for update;
  if not found then raise exception 'offer not found' using errcode = 'no_data_found'; end if;
  select * into m from mymeal.meals where id = o.meal_id for update;
  v := mymeal.plan_for_owner(m.plan_id);
  if o.used_at is not null then raise exception 'this offer was already used' using errcode = 'check_violation'; end if;
  if o.expires_at < now() then raise exception 'this offer has expired' using errcode = 'check_violation'; end if;
  if v.status = 'rejected' then raise exception 'this plan is closed' using errcode = 'check_violation'; end if;
  if v.status = 'pending_dietitian_review' then raise exception 'this plan is waiting for a review' using errcode = 'check_violation'; end if;
  if m.status <> 'scheduled' then raise exception 'this meal cannot be changed now' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  select name into v_old from mymeal.recipes where id = m.recipe_id;
  select name into v_new from mymeal.recipes where id = o.recipe_id;
  update mymeal.meals set recipe_id = o.recipe_id, checked_at = now(),
    changed_after_confirm = (v.status in ('confirmed', 'in_progress')) where id = m.id;
  for k in select jsonb_object_keys(o.portions) loop
    update mymeal.meal_eaters set portion = (o.portions ->> k)::numeric where meal_id = m.id and profile_id = k::uuid;
  end loop;
  update mymeal.swap_offers set used_at = now() where id = o.id;
  insert into mymeal.meal_swaps (household_id, plan_id, meal_id, kind, old_name, new_name, profile_ids, actor_id, engine_version, prompt_version)
    select v.household_id, v.id, m.id, 'swap', v_old, v_new,
           coalesce((select array_agg(profile_id) from mymeal.meal_eaters where meal_id = m.id), '{}'), auth.uid(),
           r.engine_version, r.prompt_version from mymeal.recipes r where r.id = o.recipe_id;
  perform mymeal.touch_plan_after_change(v.id);
end;
$$;

-- AC-PLN-13: a different amount of the same dish for one person
create function mymeal.set_portion(p_meal uuid, p_profile uuid, p_portion numeric) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
  v_name text;
begin
  select * into m from mymeal.meals where id = p_meal for update;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if v.status = 'rejected' then raise exception 'this plan is closed' using errcode = 'check_violation'; end if;
  if v.status = 'pending_dietitian_review' then raise exception 'this plan is waiting for a review' using errcode = 'check_violation'; end if;
  if m.status <> 'scheduled' then raise exception 'this meal cannot be changed now' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  update mymeal.meal_eaters set portion = p_portion where meal_id = p_meal and profile_id = p_profile;   -- 0.5 to 2 by the table's check
  if not found then raise exception 'this person does not eat this meal' using errcode = 'no_data_found'; end if;
  update mymeal.meals set changed_after_confirm = changed_after_confirm or v.status in ('confirmed', 'in_progress') where id = p_meal;
  select name into v_name from mymeal.recipes where id = m.recipe_id;
  insert into mymeal.meal_swaps (household_id, plan_id, meal_id, kind, old_name, new_name, profile_ids, actor_id, engine_version, prompt_version)
    values (v.household_id, v.id, m.id, 'portion', v_name, v_name, array[p_profile], auth.uid(), m.engine_version, m.prompt_version);
  perform mymeal.touch_plan_after_change(v.id);
end;
$$;

-- ---------- row-level security and privileges ----------
alter table mymeal.meal_eaters enable row level security;
alter table mymeal.service_pauses enable row level security;
alter table mymeal.meal_swaps enable row level security;
alter table mymeal.swap_offers enable row level security;

create policy meal_eaters_select on mymeal.meal_eaters for select to authenticated
  using (meal_id in (select id from mymeal.meals));
create policy service_pauses_select on mymeal.service_pauses for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations', 'support']));
create policy meal_swaps_select on mymeal.meal_swaps for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations', 'ai_quality'])
         or mymeal.my_role() = 'dietitian');
create policy swap_offers_select on mymeal.swap_offers for select to authenticated
  using (meal_id in (select m.id from mymeal.meals m where m.plan_id in
        (select id from mymeal.meal_plans where household_id in (select mymeal.my_households()))));

create policy active_only on mymeal.meal_eaters as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.service_pauses as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.meal_swaps as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.swap_offers as restrictive for all to authenticated using ((select mymeal.is_active()));

revoke all on mymeal.meal_eaters, mymeal.service_pauses, mymeal.meal_swaps, mymeal.swap_offers from public, anon, authenticated;
grant select on mymeal.meal_eaters, mymeal.service_pauses, mymeal.meal_swaps, mymeal.swap_offers to authenticated;
grant all on mymeal.meal_eaters, mymeal.service_pauses, mymeal.meal_swaps, mymeal.swap_offers to service_role;

revoke execute on function
  mymeal.before_cutoff(date), mymeal.notify_cook(uuid, text), mymeal.check_review(), mymeal.close_rejected_plan(),
  mymeal.guard_meal_writes(), mymeal.plan_for_owner(uuid), mymeal.touch_plan_after_change(uuid),
  mymeal.confirm_plan(uuid), mymeal.skip_meal(uuid), mymeal.pause_service(uuid, date, date), mymeal.end_pause(uuid, date),
  mymeal.choose_swap(uuid), mymeal.set_portion(uuid, uuid, numeric)
  from public, anon, authenticated;
grant execute on function
  mymeal.before_cutoff(date), mymeal.confirm_plan(uuid), mymeal.skip_meal(uuid), mymeal.pause_service(uuid, date, date),
  mymeal.end_pause(uuid, date), mymeal.choose_swap(uuid), mymeal.set_portion(uuid, uuid, numeric)
  to authenticated, service_role;
grant execute on function mymeal.notify_cook(uuid, text), mymeal.plan_for_owner(uuid), mymeal.touch_plan_after_change(uuid) to service_role;

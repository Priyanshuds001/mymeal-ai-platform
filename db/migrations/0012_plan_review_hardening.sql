-- Spec 006 part 1, review follow-ups (ECC database and healthcare reviews of 0010/0011). Never edit applied migrations; this one is new.
-- 1. a review's time is set by the server, and an approval names the plan version the reviewer actually saw
-- 2. nobody signed in writes meal_plans directly (an admin could clear medical_flag and confirm)
-- 3. the database knows when a person's health data last changed, and refuses to confirm, resume or swap on a stale safety check
-- 4. confirm needs eaters on every meal and no open unsafe flag; swaps and portions need consent; a running medical plan is not swapped

-- ---------- health data change marker ----------
alter table mymeal.health_profiles add column health_changed_at timestamptz not null default clock_timestamp();

create function mymeal.stamp_health_change() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  new.health_changed_at := clock_timestamp();   -- never taken from the caller
  return new;
end;
$$;
create trigger health_profiles_stamp before insert or update on mymeal.health_profiles
  for each row execute function mymeal.stamp_health_change();

-- an allergy added, edited or removed marks the person as changed
create function mymeal.touch_profile_health() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  update mymeal.health_profiles set health_changed_at = clock_timestamp()
    where id = coalesce(new.profile_id, old.profile_id);
  return coalesce(new, old);
end;
$$;
create trigger allergies_touch_profile after insert or update or delete on mymeal.allergies
  for each row execute function mymeal.touch_profile_health();

-- true when the meal's safety check is missing or older than a health change for anyone who eats it, or someone has no consent
create function mymeal.meal_check_stale(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select m.checked_at is null
      or not exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id)
      or exists (select 1 from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id
                 where e.meal_id = m.id and (hp.health_changed_at > m.checked_at or not mymeal.has_consent(e.profile_id)))
  from mymeal.meals m where m.id = p_meal
$$;

-- an offer is stamped with the real clock, so "health changed after the offer" is exact even inside one transaction
alter table mymeal.swap_offers alter column created_at set default clock_timestamp();

-- ---------- reviews ----------
alter table mymeal.dietitian_reviews add column reviewed_change_at timestamptz;   -- the plan's last_change_at as the reviewer saw it

create function mymeal.stamp_review_time() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  new.created_at := clock_timestamp();
  return new;
end;
$$;
create trigger dietitian_reviews_stamp before insert on mymeal.dietitian_reviews
  for each row execute function mymeal.stamp_review_time();

create or replace function mymeal.check_review() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  p mymeal.meal_plans;
begin
  select * into p from mymeal.meal_plans where id = new.plan_id;
  if exists (select 1 from mymeal.households h where h.id = p.household_id and h.owner_id = new.reviewer_id) then
    raise exception 'a reviewer cannot review their own household' using errcode = 'insufficient_privilege';
  end if;
  if new.decision <> 'approved' and btrim(coalesce(new.notes, '')) = '' then
    raise exception 'a note is needed unless the plan is approved' using errcode = 'invalid_parameter_value';
  end if;
  if new.decision = 'approved' and new.reviewed_change_at is distinct from p.last_change_at then
    raise exception 'the plan changed after it was opened for review' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ---------- plans are written only by the functions and the server ----------
drop policy plans_write on mymeal.meal_plans;
revoke insert, update, delete on mymeal.meal_plans from authenticated;

alter table mymeal.meal_plans add column open_unsafe_flags integer not null default 0 check (open_unsafe_flags >= 0);   -- set by the server

-- ---------- confirm ----------
create or replace function mymeal.confirm_plan(p_plan uuid) returns boolean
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
  if v.open_unsafe_flags > 0 then
    raise exception 'the plan has an open safety flag' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped' and m.checked_at is null) then
    raise exception 'a meal has not passed the safety checks' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped'
             and not exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id)) then
    raise exception 'a meal has nobody assigned to eat it' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meal_eaters e join mymeal.meals m on m.id = e.meal_id
             where m.plan_id = p_plan and m.status <> 'skipped' and not mymeal.has_consent(e.profile_id)) then
    raise exception 'someone in this plan has not given consent to use health data' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped' and mymeal.meal_check_stale(m.id)) then
    raise exception 'health information changed after a meal was checked' using errcode = 'check_violation';
  end if;
  update mymeal.meal_plans set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = p_plan;   -- the dietitian gate runs here
  return true;
end;
$$;

-- ---------- end a pause: only meals that are still safely checked come back, and the cook is told ----------
create or replace function mymeal.end_pause(p_pause uuid, p_new_end date default null) returns integer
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
  update mymeal.meals m
    set status = 'scheduled', skip_reason = null,
        changed_after_confirm = m.changed_after_confirm or exists (select 1 from mymeal.meal_plans q where q.id = m.plan_id and q.status in ('confirmed', 'in_progress'))
    where m.skip_reason = 'paused' and m.status = 'skipped' and m.slot_date between v_from and p.end_date
      and mymeal.before_cutoff(m.slot_date)
      and m.plan_id in (select id from mymeal.meal_plans where household_id = p.household_id and status not in ('rejected', 'completed'))
      and not mymeal.meal_check_stale(m.id);   -- consent withdrawn, health data changed, or never checked: it stays skipped
  get diagnostics n = row_count;
  if n > 0 then perform mymeal.notify_cook(p.household_id, 'Service resumed for ' || n || ' meal(s)'); end if;
  return n;
end;
$$;

-- ---------- swaps and portions ----------
create or replace function mymeal.choose_swap(p_offer uuid) returns void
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
  if v.medical_flag and v.status in ('in_progress', 'completed') then
    raise exception 'this plan has started; contact support to change it' using errcode = 'check_violation';
  end if;
  if m.status <> 'scheduled' then raise exception 'this meal cannot be changed now' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.meal_eaters where meal_id = m.id) then
    raise exception 'nobody is assigned to this meal' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id and not mymeal.has_consent(e.profile_id)) then
    raise exception 'someone eating this meal has not given consent to use health data' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id
             where e.meal_id = m.id and hp.health_changed_at > o.created_at) then
    raise exception 'health information changed after this option was checked; ask for new options' using errcode = 'check_violation';
  end if;
  select name into v_old from mymeal.recipes where id = m.recipe_id;
  select name into v_new from mymeal.recipes where id = o.recipe_id;
  update mymeal.meals set recipe_id = o.recipe_id, checked_at = o.created_at,   -- checked when the offer was made, not when it was picked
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

create or replace function mymeal.set_portion(p_meal uuid, p_profile uuid, p_portion numeric) returns void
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
  if v.medical_flag and v.status in ('in_progress', 'completed') then
    raise exception 'this plan has started; contact support to change it' using errcode = 'check_violation';
  end if;
  if m.status <> 'scheduled' then raise exception 'this meal cannot be changed now' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  if exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id and not mymeal.has_consent(e.profile_id)) then
    raise exception 'someone eating this meal has not given consent to use health data' using errcode = 'check_violation';
  end if;
  update mymeal.meal_eaters set portion = p_portion where meal_id = p_meal and profile_id = p_profile;   -- 0.5 to 2 by the table's check
  if not found then raise exception 'this person does not eat this meal' using errcode = 'no_data_found'; end if;
  update mymeal.meals set changed_after_confirm = changed_after_confirm or v.status in ('confirmed', 'in_progress') where id = p_meal;
  select name into v_name from mymeal.recipes where id = m.recipe_id;
  insert into mymeal.meal_swaps (household_id, plan_id, meal_id, kind, old_name, new_name, profile_ids, actor_id, engine_version, prompt_version)
    values (v.household_id, v.id, m.id, 'portion', v_name, v_name, array[p_profile], auth.uid(), m.engine_version, m.prompt_version);
  perform mymeal.touch_plan_after_change(v.id);
end;
$$;

-- ---------- privileges for the new functions ----------
revoke execute on function mymeal.stamp_health_change(), mymeal.touch_profile_health(), mymeal.meal_check_stale(uuid),
  mymeal.stamp_review_time() from public, anon, authenticated;
grant execute on function mymeal.meal_check_stale(uuid) to service_role;

-- Spec 004 / 0009: fixes from the database and healthcare reviews of 0008. Never edit applied migrations; this one is new.

-- ---------- a fixed list of allergen tags, and a guard on how allergies are classified (SAF-12, AC-ONB-13) ----------
create table mymeal.allergen_tags (
  tag text primary key check (tag <> '' and tag = lower(btrim(tag)))
);
-- the same tags as lib/onboarding/allergens.ts (KNOWN_ALLERGENS) and the ingredient data
insert into mymeal.allergen_tags (tag) values ('egg'), ('fish'), ('gluten'), ('milk'), ('mustard'), ('peanut'), ('sesame'), ('shellfish'), ('soy'), ('tree_nut');

alter table mymeal.allergies add column typed_text text;   -- what the customer typed, kept when a clinician maps it

-- clinical roles: dietitians and the super admin (not every role that can read health data)
create function mymeal.is_clinical() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select mymeal.is_active() and (mymeal.my_role() = 'dietitian' or mymeal.my_admin_role() = 'super_admin')
$$;

-- A customer cannot confirm their own typed allergy, change how a row is classified, or save a tag the safety rules do not know.
create function mymeal.guard_allergy_rows() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user <> 'authenticated' or mymeal.is_clinical() then return new; end if;
  if tg_op = 'INSERT' then
    if new.typed then new.confirmed := false; end if;
    new.typed_text := null;
  elsif new.typed is distinct from old.typed or new.confirmed is distinct from old.confirmed or new.typed_text is distinct from old.typed_text then
    raise exception 'only a clinician can change how an allergy is classified' using errcode = 'insufficient_privilege';
  end if;
  if not new.typed and not exists (select 1 from mymeal.allergen_tags where tag = new.allergen) then
    raise exception 'unknown allergen tag: %', new.allergen using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger allergies_guard before insert or update on mymeal.allergies
  for each row execute function mymeal.guard_allergy_rows();

-- one typed entry can map to several tags ("peanuts and milk"); a tag must be a known one; consent must be on record
drop function mymeal.admin_map_allergy(uuid, text, text);
create function mymeal.admin_map_allergy(p_allergy_id uuid, p_allergens text[], p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  a mymeal.allergies;
  hp mymeal.health_profiles;
  v_role text;
  t text;
  i integer;
  v_tags text[] := '{}';
begin
  if not mymeal.is_clinical() then
    raise exception 'only a dietitian or the super admin can map allergies' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to map an allergy' using errcode = 'invalid_parameter_value';
  end if;
  if p_allergens is null or cardinality(p_allergens) = 0 then
    raise exception 'at least one allergen tag is required' using errcode = 'invalid_parameter_value';
  end if;
  foreach t in array p_allergens loop
    t := lower(btrim(coalesce(t, '')));
    if not exists (select 1 from mymeal.allergen_tags where tag = t) then
      raise exception 'unknown allergen tag: %', t using errcode = 'invalid_parameter_value';
    end if;
    if not t = any (v_tags) then v_tags := v_tags || t; end if;
  end loop;
  select * into a from mymeal.allergies where id = p_allergy_id for update;
  if not found then
    raise exception 'allergy not found' using errcode = 'no_data_found';
  end if;
  if not a.typed or a.confirmed then
    raise exception 'this allergy is already mapped' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(a.profile_id::text, 0));
  if not mymeal.has_consent(a.profile_id) then
    raise exception 'no consent on record for this person' using errcode = 'insufficient_privilege';
  end if;
  select * into hp from mymeal.health_profiles where id = a.profile_id;
  update mymeal.allergies set allergen = v_tags[1], confirmed = true, typed_text = a.allergen where id = a.id;
  for i in 2 .. cardinality(v_tags) loop
    insert into mymeal.allergies (profile_id, allergen, severity, typed, confirmed, typed_text)
    values (a.profile_id, v_tags[i], a.severity, false, true, a.allergen);
  end loop;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
  values (hp.household_id, hp.id, 'allergies', 'now', 'health', auth.uid());
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  values (auth.uid(), v_role, 'admin', hp.id, hp.household_id, 'admin_map_allergy', btrim(p_reason),
          jsonb_build_object('allergy_id', a.id, 'tags', to_jsonb(v_tags)));
end;
$$;

-- ---------- home fields move out of households, so support, ai_quality and requested cooks cannot read them ----------
create table mymeal.household_preferences (
  household_id uuid primary key references mymeal.households (id) on delete cascade,
  food_rules text[] not null default '{}' check (cardinality(food_rules) <= 50),
  favourite_dishes text[] not null default '{}' check (cardinality(favourite_dishes) <= 50),
  dishes_to_avoid text[] not null default '{}' check (cardinality(dishes_to_avoid) <= 50),
  planner_notes text check (length(planner_notes) <= 500),
  ai_menus_need_approval boolean not null default true
);
insert into mymeal.household_preferences (household_id, food_rules, favourite_dishes, dishes_to_avoid, planner_notes, ai_menus_need_approval)
  select id, food_rules, favourite_dishes, dishes_to_avoid, planner_notes, ai_menus_need_approval from mymeal.households;

drop trigger households_guard on mymeal.households;
drop function mymeal.guard_household_fields();
alter table mymeal.households
  drop column food_rules, drop column favourite_dishes, drop column dishes_to_avoid, drop column planner_notes, drop column ai_menus_need_approval;

create function mymeal.guard_household_preferences() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user = 'authenticated' and not mymeal.is_admin(array['super_admin', 'operations']) then
    if tg_op = 'INSERT' and new.ai_menus_need_approval is distinct from true then
      raise exception 'only staff can turn off menu approval' using errcode = 'insufficient_privilege';
    elsif tg_op = 'UPDATE' and new.ai_menus_need_approval is distinct from old.ai_menus_need_approval then
      raise exception 'only staff can change menu approval' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;
create trigger household_preferences_guard before insert or update on mymeal.household_preferences
  for each row execute function mymeal.guard_household_preferences();

alter table mymeal.household_preferences enable row level security;
alter table mymeal.allergen_tags enable row level security;
create policy household_prefs_select on mymeal.household_preferences for select to authenticated
  using (household_id in (select mymeal.my_households())
         or mymeal.is_admin(array['super_admin', 'operations'])
         or household_id in (select mymeal.cook_households(array['accepted', 'active'])));
create policy household_prefs_write on mymeal.household_preferences for all to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations']))
  with check (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations']));
create policy allergen_tags_select on mymeal.allergen_tags for select to authenticated using (true);
create policy allergen_tags_write on mymeal.allergen_tags for all to authenticated
  using (mymeal.is_admin(array['super_admin'])) with check (mymeal.is_admin(array['super_admin']));
create policy active_only on mymeal.household_preferences as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.allergen_tags as restrictive for all to authenticated using ((select mymeal.is_active()));

-- ---------- evidence rows: the server sets the time; consent writes are serialised per person (review M1, M3) ----------
create function mymeal.stamp_evidence() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  new.created_at := now();
  return new;
end;
$$;
create trigger consent_records_stamp before insert on mymeal.consent_records
  for each row execute function mymeal.stamp_evidence();
create trigger profile_changes_stamp before insert on mymeal.profile_changes
  for each row execute function mymeal.stamp_evidence();

create function mymeal.lock_consent_profile() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text, 0));
  return new;
end;
$$;
create trigger consent_records_lock before insert on mymeal.consent_records
  for each row execute function mymeal.lock_consent_profile();

-- a withdrawal is written to the change log at once, so screens and the planner can act on it (AC-ONB-10, 26)
create function mymeal.log_consent_withdrawal() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.action = 'withdrawn' then
    insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
    values (new.household_id, new.profile_id, 'consent', 'now', 'health', new.recorded_by);
  end if;
  return new;
end;
$$;
create trigger consent_records_withdrawal after insert on mymeal.consent_records
  for each row execute function mymeal.log_consent_withdrawal();

-- ---------- consent state is private to the household and staff (review M4) ----------
create or replace function mymeal.has_consent(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select case
    when current_setting('role', true) = 'authenticated' and not (
      p_profile_id in (select id from mymeal.health_profiles where household_id in (select mymeal.my_households()))
      or mymeal.is_admin() or mymeal.my_role() = 'dietitian'
    ) then false
    else coalesce((select action = 'given' from mymeal.consent_records where profile_id = p_profile_id order by seq desc limit 1), false)
  end
$$;

-- ---------- consent guard on every customer-writable health table (review L1, M7) ----------
create function mymeal.require_consent_by_profile() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if not mymeal.has_consent(new.profile_id) then
    raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger food_preferences_consent before insert or update on mymeal.food_preferences
  for each row execute function mymeal.require_consent_by_profile();
create trigger fasting_days_consent before insert or update on mymeal.fasting_days
  for each row execute function mymeal.require_consent_by_profile();

-- ---------- goals by age: only on change, sane dates, Indian time, healthy growth is the only goal under 18 (review M5, M1) ----------
create or replace function mymeal.check_goal_for_age() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_age integer;
begin
  if new.birth_date is null then return new; end if;
  if tg_op = 'UPDATE' and (new.goal, new.birth_date) is not distinct from (old.goal, old.birth_date) then return new; end if;
  if new.birth_date > v_today or new.birth_date < date '1900-01-01' then
    raise exception 'date of birth is not valid' using errcode = 'check_violation';
  end if;
  if new.goal is null then return new; end if;
  v_age := extract(year from age(v_today, new.birth_date));
  if v_age < 18 and new.goal <> 'healthy_growth' then
    raise exception 'people under 18 can only have the healthy growth goal' using errcode = 'check_violation';
  elsif v_age >= 18 and new.goal = 'healthy_growth' then
    raise exception 'healthy growth is only for people under 18' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ranges the app already enforces, applied to new writes (existing rows are not re-checked)
alter table mymeal.health_profiles
  add constraint health_profiles_height_range check (height_cm between 50 and 250) not valid,
  add constraint health_profiles_weight_range check (weight_kg between 10 and 300) not valid,
  add constraint health_profiles_target_range check (target_weight_kg between 10 and 300) not valid,
  add constraint health_profiles_pace_range check (pace_kg_per_week between 0 and 1) not valid,
  add constraint health_profiles_name_present check (btrim(name) <> '') not valid;

-- ---------- admin edit: log only what changed, serialise with consent, refuse a blank name (review M6) ----------
create or replace function mymeal.admin_edit_member(p_profile_id uuid, p_reason text, p_patch jsonb) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  r mymeal.health_profiles;
  k text;
  v_role text;
  v_before jsonb;
  v_after jsonb;
  v_changed text[] := '{}';
  v_allowed text[] := array['name', 'sex', 'birth_date', 'height_cm', 'weight_kg', 'target_weight_kg', 'goal', 'pace_kg_per_week', 'activity', 'diet'];
begin
  if not mymeal.is_admin(array['super_admin', 'operations']) or not mymeal.is_active() then
    raise exception 'not allowed to edit members' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to edit a member' using errcode = 'invalid_parameter_value';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'nothing to change' using errcode = 'invalid_parameter_value';
  end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not k = any (v_allowed) then
      raise exception 'field not allowed: %', k using errcode = 'invalid_parameter_value';
    end if;
  end loop;
  if p_patch ? 'name' and btrim(coalesce(p_patch ->> 'name', '')) = '' then
    raise exception 'a name cannot be blank' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text, 0));
  select * into r from mymeal.health_profiles where id = p_profile_id for update;
  if not found then
    raise exception 'profile not found' using errcode = 'no_data_found';
  end if;
  if not mymeal.has_consent(r.id) then
    raise exception 'no consent on record for this person' using errcode = 'insufficient_privilege';
  end if;
  v_before := to_jsonb(r);

  update mymeal.health_profiles set
    name = coalesce(p_patch ->> 'name', name),
    sex = coalesce(p_patch ->> 'sex', sex),
    birth_date = coalesce((p_patch ->> 'birth_date')::date, birth_date),
    height_cm = coalesce((p_patch ->> 'height_cm')::numeric, height_cm),
    weight_kg = coalesce((p_patch ->> 'weight_kg')::numeric, weight_kg),
    target_weight_kg = coalesce((p_patch ->> 'target_weight_kg')::numeric, target_weight_kg),
    goal = coalesce(p_patch ->> 'goal', goal),
    pace_kg_per_week = coalesce((p_patch ->> 'pace_kg_per_week')::numeric, pace_kg_per_week),
    activity = coalesce(p_patch ->> 'activity', activity),
    diet = coalesce(p_patch ->> 'diet', diet)
  where id = r.id;

  select to_jsonb(h) into v_after from mymeal.health_profiles h where h.id = r.id;
  for k in select jsonb_object_keys(p_patch) loop
    if v_before -> k is distinct from v_after -> k then v_changed := v_changed || k; end if;
  end loop;
  if cardinality(v_changed) = 0 then return; end if;

  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  foreach k in array v_changed loop
    insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
    values (r.household_id, r.id, k, 'next_plan', case when k = 'name' then 'profile' else 'health' end, auth.uid());
  end loop;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  values (auth.uid(), v_role, 'admin', r.id, r.household_id, 'admin_edit_member', btrim(p_reason),
          jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;

-- ---------- privileges ----------
create index on mymeal.fasting_calendar (on_date);

revoke all on mymeal.allergen_tags, mymeal.household_preferences from public, anon, authenticated;
grant select on mymeal.allergen_tags to authenticated;
grant select, insert, update, delete on mymeal.household_preferences to authenticated;
grant all on mymeal.allergen_tags, mymeal.household_preferences to service_role;

revoke execute on function
  mymeal.is_clinical(), mymeal.guard_allergy_rows(), mymeal.admin_map_allergy(uuid, text[], text), mymeal.guard_household_preferences(),
  mymeal.stamp_evidence(), mymeal.lock_consent_profile(), mymeal.log_consent_withdrawal(), mymeal.require_consent_by_profile(),
  mymeal.has_consent(uuid), mymeal.admin_edit_member(uuid, text, jsonb), mymeal.check_goal_for_age(),
  mymeal.require_consent_profile(), mymeal.require_consent_allergy()
  from public, anon, authenticated;
grant execute on function
  mymeal.is_clinical(), mymeal.admin_map_allergy(uuid, text[], text), mymeal.has_consent(uuid), mymeal.admin_edit_member(uuid, text, jsonb)
  to authenticated, service_role;

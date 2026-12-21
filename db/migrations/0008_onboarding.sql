-- Spec 004 / 0008: consent records, change log, fasting calendar, home fields, consent and age rules, audited admin edits.
-- Never edit this file after it is applied; add a new migration instead.

-- ---------- consent (AC-ONB-08, 09, 10, 31) ----------
-- profile_id and household_id are plain ids with no foreign key on purpose: removing a person must not remove the
-- evidence that they consented, and these tables reject deletes (the same rule as audit_log).
create table mymeal.consent_records (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  household_id uuid not null,
  profile_id uuid not null,
  action text not null check (action in ('given', 'withdrawn')),
  version text not null check (btrim(version) <> ''),
  purpose text not null default 'plan_meals' check (purpose in ('plan_meals')),
  recorded_by uuid,
  created_at timestamptz not null default now()
);
create index on mymeal.consent_records (profile_id, seq desc);
create index on mymeal.consent_records (household_id);

create trigger consent_records_append_only before update or delete on mymeal.consent_records
  for each row execute function mymeal.forbid_change();
create trigger consent_records_no_truncate before truncate on mymeal.consent_records
  for each statement execute function mymeal.forbid_change();

-- the planner and the write guards ask this; the newest record wins
create function mymeal.has_consent(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((select action = 'given' from mymeal.consent_records where profile_id = p_profile_id order by seq desc limit 1), false)
$$;

-- ---------- change log (AC-ONB-27): which field changed, never its value ----------
create table mymeal.profile_changes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  profile_id uuid not null,
  field text not null check (btrim(field) <> ''),
  effect text not null check (effect in ('now', 'next_plan')),
  kind text not null check (kind in ('health', 'profile')),
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index on mymeal.profile_changes (profile_id, created_at desc);
create index on mymeal.profile_changes (household_id);

create trigger profile_changes_append_only before update or delete on mymeal.profile_changes
  for each row execute function mymeal.forbid_change();
create trigger profile_changes_no_truncate before truncate on mymeal.profile_changes
  for each statement execute function mymeal.forbid_change();

-- ---------- fasting calendar, kept by admins (AC-ONB-25) ----------
create table mymeal.fasting_calendar (
  id uuid primary key default gen_random_uuid(),
  festival text not null check (btrim(festival) <> ''),
  on_date date not null,
  note text,
  unique (festival, on_date)
);

-- ---------- home fields (AC-ONB-29, 32) ----------
alter table mymeal.households
  add column food_rules text[] not null default '{}',
  add column favourite_dishes text[] not null default '{}',
  add column dishes_to_avoid text[] not null default '{}',
  add column planner_notes text,
  add column ai_menus_need_approval boolean not null default true,
  add constraint households_whatsapp_format check (whatsapp is null or whatsapp ~ '^\+91[6-9][0-9]{9}$');

-- only operations and super admin decide whether AI menus need approval; a customer cannot switch the check off
create function mymeal.guard_household_fields() returns trigger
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
create trigger households_guard before insert or update on mymeal.households
  for each row execute function mymeal.guard_household_fields();

-- ---------- no health data without consent, for a signed-in customer (AC-ONB-08) ----------
-- Invoker functions on purpose: current_user is the caller's role. The server (service role) and the table owner are not blocked here;
-- the application rules in lib/onboarding refuse first, and this is the second layer for the customer path.
create function mymeal.require_consent_profile() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and (
       (new.sex, new.birth_date, new.height_cm, new.weight_kg, new.target_weight_kg, new.goal, new.pace_kg_per_week, new.activity, new.diet,
        new.conditions, new.unmapped_conditions, new.medicines, new.pregnant, new.breastfeeding)
       is not distinct from
       (old.sex, old.birth_date, old.height_cm, old.weight_kg, old.target_weight_kg, old.goal, old.pace_kg_per_week, old.activity, old.diet,
        old.conditions, old.unmapped_conditions, old.medicines, old.pregnant, old.breastfeeding)) then
    return new;
  end if;
  if (new.sex is not null or new.birth_date is not null or new.height_cm is not null or new.weight_kg is not null
      or new.target_weight_kg is not null or new.goal is not null or new.pace_kg_per_week is not null or new.activity is not null
      or new.diet is not null or new.conditions <> '{}' or new.unmapped_conditions <> '{}' or new.medicines <> '{}'
      or new.pregnant or new.breastfeeding)
     and not mymeal.has_consent(new.id) then
    raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger health_profiles_consent before insert or update on mymeal.health_profiles
  for each row execute function mymeal.require_consent_profile();

create function mymeal.require_consent_allergy() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and (new.allergen, new.severity) is not distinct from (old.allergen, old.severity) then return new; end if;
  if not mymeal.has_consent(new.profile_id) then
    raise exception 'consent is needed before health details are saved' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger allergies_consent before insert or update on mymeal.allergies
  for each row execute function mymeal.require_consent_allergy();

-- ---------- goals by age, for everyone (AC-ONB-17) ----------
create function mymeal.check_goal_for_age() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
declare v_age integer;
begin
  if new.birth_date is null or new.goal is null then return new; end if;
  v_age := extract(year from age(current_date, new.birth_date));
  if v_age < 18 and new.goal in ('lose', 'gain') then
    raise exception 'people under 18 can only have the healthy growth goal' using errcode = 'check_violation';
  elsif v_age >= 18 and new.goal = 'healthy_growth' then
    raise exception 'healthy growth is only for people under 18' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger health_profiles_goal_age before insert or update on mymeal.health_profiles
  for each row execute function mymeal.check_goal_for_age();

-- ---------- audited admin edits (AC-ONB-29, 30, 31) ----------
-- Operations and super admin may edit a member; the edit needs a reason and consent, and writes the audit log
-- (field names only) and the change log. Support and the clinical roles cannot use it.
create function mymeal.admin_edit_member(p_profile_id uuid, p_reason text, p_patch jsonb) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  r mymeal.health_profiles;
  k text;
  v_role text;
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
  select * into r from mymeal.health_profiles where id = p_profile_id for update;
  if not found then
    raise exception 'profile not found' using errcode = 'no_data_found';
  end if;
  if not mymeal.has_consent(r.id) then
    raise exception 'no consent on record for this person' using errcode = 'insufficient_privilege';
  end if;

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

  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  for k in select jsonb_object_keys(p_patch) loop
    insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
    values (r.household_id, r.id, k, 'next_plan', case when k = 'name' then 'profile' else 'health' end, auth.uid());
  end loop;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  values (auth.uid(), v_role, 'admin', r.id, r.household_id, 'admin_edit_member', btrim(p_reason),
          jsonb_build_object('fields', (select jsonb_agg(x order by x) from jsonb_object_keys(p_patch) x)));
end;
$$;

-- A typed allergy is held until a clinical role maps it to a tag the safety rules know (AC-ONB-13).
create function mymeal.admin_map_allergy(p_allergy_id uuid, p_allergen text, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  a mymeal.allergies;
  hp mymeal.health_profiles;
  v_role text;
begin
  if not mymeal.can('read_health') then
    raise exception 'not allowed to map allergies' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to map an allergy' using errcode = 'invalid_parameter_value';
  end if;
  if p_allergen is null or btrim(p_allergen) = '' then
    raise exception 'an allergen tag is required' using errcode = 'invalid_parameter_value';
  end if;
  select * into a from mymeal.allergies where id = p_allergy_id for update;
  if not found then
    raise exception 'allergy not found' using errcode = 'no_data_found';
  end if;
  if not a.typed or a.confirmed then
    raise exception 'this allergy is already mapped' using errcode = 'invalid_parameter_value';
  end if;
  select * into hp from mymeal.health_profiles where id = a.profile_id;
  update mymeal.allergies set allergen = btrim(p_allergen), confirmed = true where id = a.id;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
  values (hp.household_id, hp.id, 'allergies', 'now', 'health', auth.uid());
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  values (auth.uid(), v_role, 'admin', hp.id, hp.household_id, 'admin_map_allergy', btrim(p_reason), jsonb_build_object('allergy_id', a.id));
end;
$$;

-- ---------- row-level security and privileges ----------
alter table mymeal.consent_records enable row level security;
alter table mymeal.profile_changes enable row level security;
alter table mymeal.fasting_calendar enable row level security;

-- the customer records their own consent; an admin cannot do it for them (AC-ONB-31)
create policy consent_select on mymeal.consent_records for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin']));
create policy consent_insert on mymeal.consent_records for insert to authenticated
  with check (household_id in (select mymeal.my_households())
              and recorded_by = auth.uid()
              and profile_id in (select id from mymeal.health_profiles where household_id = consent_records.household_id));

create policy changes_select on mymeal.profile_changes for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin']));
create policy changes_insert on mymeal.profile_changes for insert to authenticated
  with check (household_id in (select mymeal.my_households())
              and actor_id = auth.uid()
              and profile_id in (select id from mymeal.health_profiles where household_id = profile_changes.household_id));

create policy fasting_calendar_select on mymeal.fasting_calendar for select to authenticated using (true);
create policy fasting_calendar_write on mymeal.fasting_calendar for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));

-- a switched-off person is refused here too (AC-AUTH-27)
create policy active_only on mymeal.consent_records as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.profile_changes as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.fasting_calendar as restrictive for all to authenticated using ((select mymeal.is_active()));

revoke all on mymeal.consent_records, mymeal.profile_changes, mymeal.fasting_calendar from public, anon, authenticated;
grant select, insert on mymeal.consent_records, mymeal.profile_changes to authenticated;
grant select, insert, update, delete on mymeal.fasting_calendar to authenticated;
grant all on mymeal.consent_records, mymeal.profile_changes, mymeal.fasting_calendar to service_role;

revoke execute on function
  mymeal.has_consent(uuid), mymeal.guard_household_fields(), mymeal.require_consent_profile(), mymeal.require_consent_allergy(),
  mymeal.check_goal_for_age(), mymeal.admin_edit_member(uuid, text, jsonb), mymeal.admin_map_allergy(uuid, text, text)
  from public, anon;
grant execute on function
  mymeal.has_consent(uuid), mymeal.admin_edit_member(uuid, text, jsonb), mymeal.admin_map_allergy(uuid, text, text)
  to authenticated, service_role;

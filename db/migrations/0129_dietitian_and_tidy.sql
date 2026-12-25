-- A dietitian can be invited from the team page (AC-ADM-34, MYAI-027), old dish ideas are cleared every day (AC-PLN-47), and a new name is
-- not a change of health details (AC-PLN-48). A home's area comes from the address the family saves (AC-ADX-19).
-- Tested by db/tests/dietitian_and_tidy.test.sql.

-- 1. The invite may name a dietitian. In mymeal.users that is a role of its own, with no admin role.
alter table mymeal.staff_invites drop constraint staff_invites_admin_role_check;
alter table mymeal.staff_invites add constraint staff_invites_admin_role_check check (admin_role in ('super_admin', 'operations', 'support', 'ai_quality', 'dietitian'));

do $$
declare d text; n text; r record;
begin
  for r in select * from (values
    ('mymeal.invite_staff(text, text)', '''support'', ''ai_quality'')', '''support'', ''ai_quality'', ''dietitian'')'),
    ('mymeal.handle_new_auth_user()', 'v_role := ''admin'';
        v_admin := v_invite.admin_role;', 'v_role := case when v_invite.admin_role = ''dietitian'' then ''dietitian'' else ''admin'' end;
        v_admin := nullif(v_invite.admin_role, ''dietitian'');'),
    ('mymeal.handle_auth_user_update()', 'set role = ''admin'', admin_role = v_invite.admin_role where', 'set role = case when v_invite.admin_role = ''dietitian'' then ''dietitian'' else ''admin'' end,
          admin_role = nullif(v_invite.admin_role, ''dietitian'') where'),
    ('mymeal.change_admin_role(uuid, text)', '''support'', ''ai_quality'')', '''support'', ''ai_quality'', ''dietitian'')'),
    ('mymeal.change_admin_role(uuid, text)', 'select admin_role into v_old from mymeal.users where id = p_user and role = ''admin'';', 'select coalesce(admin_role, role) into v_old from mymeal.users where id = p_user and role in (''admin'', ''dietitian'');'),
    ('mymeal.change_admin_role(uuid, text)', 'set admin_role = p_admin_role where', 'set role = case when p_admin_role = ''dietitian'' then ''dietitian'' else ''admin'' end, admin_role = nullif(p_admin_role, ''dietitian'') where'),
    ('mymeal.admin_team()', '''role'', u.admin_role,', '''role'', coalesce(u.admin_role, u.role),'),
    ('mymeal.admin_team()', 'where u.role = ''admin''', 'where u.role in (''admin'', ''dietitian'')'),
    ('mymeal.daily_billing()', '''weeks'', mymeal.remind_next_week())', '''weeks'', mymeal.remind_next_week(), ''tidied'', mymeal.tidy_dish_ideas())'),
    ('mymeal.health_facts(uuid)', '''{medicines,health_changed_at,', '''{name,medicines,health_changed_at,'),
    ('mymeal.admin_home(uuid)', '''plan'', s.plan_kind,', '''plan'', case when s.is_trial and s.status in (''active'', ''paused'') then ''trial'' else s.plan_kind end,'),
    ('mymeal.admin_home(uuid)', 'left join lateral (select status, plan_kind from', 'left join lateral (select status, plan_kind, is_trial from'),
    ('mymeal.admin_customers()', '''plan'', s.plan_kind,', '''plan'', case when s.is_trial and s.status in (''active'', ''paused'') then ''trial'' else s.plan_kind end,'),
    ('mymeal.admin_customers()', 'left join lateral (select status, plan_kind, trial_ends_on from', 'left join lateral (select status, plan_kind, is_trial, trial_ends_on from')
  ) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed: %', r.fn, r.was; end if;
    execute n;
  end loop;
end $$;

-- 2. Every list of other dishes saves new offers and recipes, and an offer can be used for 15 minutes only. A day later they go, but never a
-- recipe that a meal, another offer or a choice sent to a family (which keeps the id inside its picks) still points at.
create function mymeal.tidy_dish_ideas() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_gone integer;
begin
  delete from mymeal.swap_offers where expires_at < now() - interval '1 day';
  delete from mymeal.recipes r where r.created_at < now() - interval '1 day'
    and not exists (select 1 from mymeal.meals m where m.recipe_id = r.id)
    and not exists (select 1 from mymeal.swap_offers o where o.recipe_id = r.id)
    and not exists (select 1 from mymeal.menu_options o where o.picks @> jsonb_build_array(jsonb_build_object('recipeId', r.id)));
  get diagnostics v_gone = row_count;
  return v_gone;
exception when others then
  -- the reminders and plan ends of the same run matter more than tidying
  raise warning 'tidy_dish_ideas failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function mymeal.tidy_dish_ideas() from public, anon, authenticated;

-- 3. Every new customer starts as "Me" and is asked for a name on Profile. Saving it moved the time of the last health change, so a week that was
-- not confirmed yet was refused, and the safety check of a confirmed one was called out of date with nothing to check again.
create or replace function mymeal.stamp_health_change() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.name is distinct from old.name and to_jsonb(new) - 'name' = to_jsonb(old) - 'name' then return new; end if;
  -- on only inside save_household_answers, while it puts an untouched person's time back
  if coalesce(current_setting('mymeal.keep_health_stamp', true), '') <> 'on' then
    new.health_changed_at := clock_timestamp();   -- never taken from the caller
  end if;
  return new;
end;
$$;

-- 4. The app asks for an address, never for an area, so every home that signed up by itself was "No area given" to staff. The area is now read
-- from the address when it names one we serve or a cook works in. An area staff typed stays, unless it came from the address that is replaced.
create function mymeal.area_in(p_address text) returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  with words(t) as (select ' ' || btrim(regexp_replace(lower(coalesce(p_address, '')), '[^[:alnum:]]+', ' ', 'g')) || ' '),
  areas(name, t) as (
    select a, ' ' || btrim(regexp_replace(lower(a), '[^[:alnum:]]+', ' ', 'g')) || ' ' from (
      select name as a from mymeal.service_areas
      union select area from mymeal.cook_profiles where verification_status = 'approved'
      union select unnest(travel_areas) from mymeal.cook_profiles where verification_status = 'approved') x
    where btrim(coalesce(a, '')) <> '')
  select a.name from areas a, words w where position(a.t in w.t) > 0 order by length(a.t) desc, a.name limit 1
$$;
revoke all on function mymeal.area_in(text) from public, anon, authenticated;

create function mymeal.area_from_address() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_area text := mymeal.area_in(new.address_line); v_old text;
begin
  if v_area is null then return null; end if;
  if tg_op = 'UPDATE' then v_old := mymeal.area_in(old.address_line); end if;
  update mymeal.households set area = v_area where id = new.household_id and (area is null or area = v_old) and area is distinct from v_area;
  return null;
end;
$$;
revoke all on function mymeal.area_from_address() from public, anon, authenticated;
create trigger household_addresses_area after insert or update of address_line on mymeal.household_addresses
  for each row execute function mymeal.area_from_address();

update mymeal.households h set area = mymeal.area_in(a.address_line) from mymeal.household_addresses a
  where a.household_id = h.id and h.area is null and mymeal.area_in(a.address_line) is not null;

-- 5. Every home that signed up by itself was called "My home", so staff could not tell two apart when they choose a cook. A home nobody has
-- named yet takes the account holder's name once they give it (AC-ADM-40). A name staff typed is never touched.
create function mymeal.home_name_of(p_person text) returns text language sql immutable set search_path = mymeal, pg_temp as $$
  select case when btrim(coalesce(p_person, '')) = '' or lower(btrim(p_person)) in ('me', 'you') then 'My home' else left(btrim(p_person), 80) || '''s home' end
$$;
revoke all on function mymeal.home_name_of(text) from public, anon, authenticated;

create function mymeal.name_home_after_holder() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not new.is_account_holder then return null; end if;
  update mymeal.households set name = mymeal.home_name_of(new.name)
    where id = new.household_id and name in ('My home', case when tg_op = 'UPDATE' then mymeal.home_name_of(old.name) else 'My home' end)
      and name <> mymeal.home_name_of(new.name);
  return null;
end;
$$;
revoke all on function mymeal.name_home_after_holder() from public, anon, authenticated;
create trigger health_profiles_home_name after insert or update of name on mymeal.health_profiles
  for each row execute function mymeal.name_home_after_holder();

update mymeal.households h set name = mymeal.home_name_of(p.name) from mymeal.health_profiles p
  where p.household_id = h.id and p.is_account_holder and h.name = 'My home' and mymeal.home_name_of(p.name) <> 'My home';

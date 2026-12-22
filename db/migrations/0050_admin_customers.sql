-- Spec 017 part C (AC-ADM-25 to 27, 34 to 38): customers, homes, members and the team, for the admin web.
-- Lists carry no health detail. Health is returned only by admin_reveal_member, which needs a reason and is audit-logged.

create function mymeal._admin_audit(p_action text, p_household uuid, p_profile uuid, p_reason text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, subject_profile_id, action, reason)
  select auth.uid(), coalesce(admin_role, role), 'admin', p_household, p_profile, p_action, p_reason from mymeal.users where id = auth.uid()
$$;
revoke all on function mymeal._admin_audit(text, uuid, uuid, text) from public, anon, authenticated;

create function mymeal._require_home_editor() returns void
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations']), false) then
    raise exception 'not allowed to edit homes' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke all on function mymeal._require_home_editor() from public, anon, authenticated;

create function mymeal.admin_customers() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed to see customers' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'householdId', h.id, 'code', mymeal.household_code(h.id), 'name', h.name, 'area', h.area, 'phone', coalesce(h.whatsapp, u.phone),
      'status', s.status, 'plan', s.plan_kind, 'trialEnds', s.trial_ends_on,
      'people', (select count(*) from mymeal.health_profiles p where p.household_id = h.id),
      'cooks', (select coalesce(jsonb_agg(distinct c.full_name), '[]') from mymeal.assignments a join mymeal.users c on c.id = a.cook_id
                where a.household_id = h.id and a.status in ('requested', 'accepted', 'active')),
      'openIssues', (select count(*) from mymeal.complaints x where x.household_id = h.id and x.status <> 'closed')
    ) order by h.name, h.id), '[]')
    from mymeal.households h
    join mymeal.users u on u.id = h.owner_id
    left join lateral (select status, plan_kind, trial_ends_on from mymeal.subscriptions where household_id = h.id order by created_at desc limit 1) s on true);
end;
$$;

-- opening a home is written to the audit log (board 81)
create function mymeal.admin_home(p_household uuid) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v jsonb;
begin
  if not mymeal.can('view_customers') then raise exception 'not allowed to see customers' using errcode = 'insufficient_privilege'; end if;
  select jsonb_build_object(
      'householdId', h.id, 'code', mymeal.household_code(h.id), 'name', h.name, 'flat', h.flat, 'area', h.area, 'whatsapp', h.whatsapp,
      'status', s.status, 'plan', s.plan_kind, 'since', h.created_at,
      'foodRules', coalesce(to_jsonb(r.food_rules), '[]'), 'favourites', coalesce(to_jsonb(r.favourite_dishes), '[]'),
      'avoid', coalesce(to_jsonb(r.dishes_to_avoid), '[]'), 'notes', r.planner_notes, 'menuApproval', coalesce(r.ai_menus_need_approval, true),
      'members', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'relation', p.relation, 'holder', p.is_account_holder,
                    'consent', mymeal.has_consent(p.id)) order by p.is_account_holder desc, p.name), '[]')
                  from mymeal.health_profiles p where p.household_id = h.id),
      'cooks', (select coalesce(jsonb_agg(jsonb_build_object('cook', c.full_name, 'meals', to_jsonb(a.meals), 'from', a.start_date, 'until', a.end_date)
                    order by a.start_date), '[]')
                from mymeal.assignments a left join mymeal.users c on c.id = a.cook_id
                where a.household_id = h.id and a.status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused')),
      'served', (select count(*) from mymeal.meals m join mymeal.meal_plans mp on mp.id = m.plan_id where mp.household_id = h.id and m.status = 'served'),
      'openIssues', (select count(*) from mymeal.complaints x where x.household_id = h.id and x.status <> 'closed'),
      'link', (select jsonb_build_object('active', l.active, 'expiresAt', l.expires_at, 'view', l.can_view, 'choose', l.can_choose,
                 'rate', l.can_rate, 'report', l.can_report, 'message', l.can_message)
               from mymeal.family_links l where l.household_id = h.id))
    into v
    from mymeal.households h
    left join mymeal.household_preferences r on r.household_id = h.id
    left join lateral (select status, plan_kind from mymeal.subscriptions where household_id = h.id order by created_at desc limit 1) s on true
    where h.id = p_household;
  if v is null then raise exception 'no such home' using errcode = 'no_data_found'; end if;
  perform mymeal._admin_audit('open_home', p_household, null, null);
  return v;
end;
$$;

create function mymeal.admin_save_home(p_household uuid, p_name text, p_flat text, p_area text, p_whatsapp text,
  p_rules text[], p_favourites text[], p_avoid text[], p_notes text, p_menu_approval boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_home_editor();
  if btrim(coalesce(p_name, '')) = '' then raise exception 'give the home a name' using errcode = 'invalid_parameter_value'; end if;
  if nullif(btrim(coalesce(p_whatsapp, '')), '') !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'the whatsapp number needs +91 and ten digits' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.households set name = btrim(p_name), flat = nullif(btrim(p_flat), ''), area = nullif(btrim(p_area), ''),
      whatsapp = nullif(btrim(p_whatsapp), '') where id = p_household;
  if not found then raise exception 'no such home' using errcode = 'no_data_found'; end if;
  insert into mymeal.household_preferences (household_id, food_rules, favourite_dishes, dishes_to_avoid, planner_notes, ai_menus_need_approval)
  values (p_household, coalesce(p_rules, '{}'), coalesce(p_favourites, '{}'), coalesce(p_avoid, '{}'), nullif(btrim(p_notes), ''), coalesce(p_menu_approval, true))
  on conflict (household_id) do update set food_rules = excluded.food_rules, favourite_dishes = excluded.favourite_dishes,
    dishes_to_avoid = excluded.dishes_to_avoid, planner_notes = excluded.planner_notes, ai_menus_need_approval = excluded.ai_menus_need_approval;
  perform mymeal._admin_audit('admin_edit_home', p_household, null, null);
end;
$$;

-- A home belongs to the customer who signs in with this number. Names only: age and health wait for that person's consent.
create function mymeal.admin_create_home(p_phone text, p_name text, p_flat text, p_area text, p_rules text[], p_meals text[], p_members text[]) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_owner uuid; v_home uuid; v_holder uuid; v_names text[]; i integer;
begin
  perform mymeal._require_home_editor();
  if coalesce(p_phone, '') !~ '^\+91[6-9][0-9]{9}$' then raise exception 'the whatsapp number needs +91 and ten digits' using errcode = 'invalid_parameter_value'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'give the home a name' using errcode = 'invalid_parameter_value'; end if;
  select array_agg(btrim(x) order by o) into v_names from unnest(p_members) with ordinality t(x, o) where btrim(x) <> '';
  if v_names is null then raise exception 'add at least one member' using errcode = 'invalid_parameter_value'; end if;
  -- auth stores a phone without the plus sign
  select u.id into v_owner from mymeal.users u join auth.users au on au.id = u.id
    where au.phone in (p_phone, substr(p_phone, 2)) and u.role = 'customer' and u.active;
  if v_owner is null then raise exception 'no customer account for that number' using errcode = 'no_data_found'; end if;
  if exists (select 1 from mymeal.households where owner_id = v_owner) then
    raise exception 'that number already has a home' using errcode = 'unique_violation';
  end if;
  insert into mymeal.households (owner_id, name, flat, area, whatsapp)
    values (v_owner, btrim(p_name), nullif(btrim(p_flat), ''), nullif(btrim(p_area), ''), p_phone) returning id into v_home;
  insert into mymeal.household_preferences (household_id, food_rules) values (v_home, coalesce(p_rules, '{}'))
    on conflict (household_id) do update set food_rules = excluded.food_rules;
  for i in 1 .. array_length(v_names, 1) loop
    insert into mymeal.health_profiles (household_id, name, relation, is_account_holder)
    values (v_home, v_names[i], case when i = 1 then 'self' end, i = 1);
  end loop;
  select id into v_holder from mymeal.health_profiles where household_id = v_home and is_account_holder;
  insert into mymeal.food_preferences (profile_id, meal_times) values (v_holder, to_jsonb(coalesce(p_meals, '{}')));
  perform mymeal._admin_audit('admin_create_home', v_home, null, null);
  return v_home;
end;
$$;

create function mymeal.admin_add_member(p_household uuid, p_name text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  perform mymeal._require_home_editor();
  if btrim(coalesce(p_name, '')) = '' then raise exception 'give the member a name' using errcode = 'invalid_parameter_value'; end if;
  if not exists (select 1 from mymeal.households where id = p_household) then raise exception 'no such home' using errcode = 'no_data_found'; end if;
  insert into mymeal.health_profiles (household_id, name) values (p_household, btrim(p_name)) returning id into v_id;
  update mymeal.households set answers_version = answers_version + 1 where id = p_household;
  perform mymeal._admin_audit('admin_add_member', p_household, v_id, null);
  return v_id;
end;
$$;

create function mymeal.admin_remove_member(p_profile uuid, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.health_profiles;
begin
  perform mymeal._require_home_editor();
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  select * into r from mymeal.health_profiles where id = p_profile for update;
  if not found then raise exception 'no such member' using errcode = 'no_data_found'; end if;
  if r.is_account_holder then raise exception 'the account holder cannot be removed' using errcode = 'check_violation'; end if;
  delete from mymeal.health_profiles where id = r.id;
  update mymeal.households set answers_version = answers_version + 1 where id = r.household_id;
  perform mymeal._admin_audit('admin_remove_member', r.household_id, r.id, btrim(p_reason));
end;
$$;

create function mymeal.admin_reveal_member(p_profile uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.health_profiles;
begin
  -- checks the role and the reason, and writes the audit row
  r := mymeal.reveal_health(p_profile, p_reason);
  return jsonb_build_object('name', r.name, 'birthDate', r.birth_date, 'ageYears', r.age_years, 'sex', r.sex, 'heightCm', r.height_cm,
    'weightKg', r.weight_kg, 'activity', r.activity, 'goal', r.goal, 'diet', r.diet, 'conditions', to_jsonb(r.conditions),
    'typedConditions', to_jsonb(r.unmapped_conditions),
    'allergies', (select coalesce(jsonb_agg(jsonb_build_object('allergen', allergen, 'severity', severity, 'typed', typed) order by allergen), '[]')
                  from mymeal.allergies where profile_id = r.id),
    'fasting', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'date', on_date, 'weekday', weekday, 'festival', festival, 'type', fasting_type)), '[]')
                from mymeal.fasting_days where profile_id = r.id and status = 'active'));
end;
$$;

-- The full member save (board 96). admin_edit_member checks role, reason and consent for the body fields.
create function mymeal.admin_save_member(p_profile uuid, p_reason text, p_basics jsonb, p_conditions text[], p_typed_conditions text[],
  p_allergies text[], p_typed_allergies text[], p_weekdays smallint[], p_dates date[], p_fasting_type text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.health_profiles; v_before text;
begin
  select * into r from mymeal.health_profiles where id = p_profile;
  if not found then raise exception 'no such member' using errcode = 'no_data_found'; end if;
  select picture into v_before from mymeal.health_picture(r.household_id) where profile_id = r.id;
  perform mymeal.admin_edit_member(p_profile, p_reason, p_basics);
  if exists (select 1 from unnest(coalesce(p_allergies, '{}')) a where not exists (select 1 from mymeal.allergen_tags t where t.tag = a)) then
    raise exception 'unknown allergen' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.health_profiles set conditions = coalesce(p_conditions, '{}'), unmapped_conditions = coalesce(p_typed_conditions, '{}'),
    conditions_declared = true, allergies_declared = true where id = r.id;
  delete from mymeal.allergies where profile_id = r.id and ((not typed and allergen <> all (coalesce(p_allergies, '{}')))
    or (typed and not confirmed and allergen <> all (coalesce(p_typed_allergies, '{}'))));
  insert into mymeal.allergies (profile_id, allergen, typed, confirmed)
    select r.id, a, false, true from unnest(coalesce(p_allergies, '{}')) a
    where not exists (select 1 from mymeal.allergies x where x.profile_id = r.id and x.allergen = a);
  insert into mymeal.allergies (profile_id, allergen, typed, confirmed)
    select r.id, btrim(a), true, false from unnest(coalesce(p_typed_allergies, '{}')) a
    where btrim(a) <> '' and not exists (select 1 from mymeal.allergies x where x.profile_id = r.id and x.allergen = btrim(a));
  -- festival fasting days are the customer's own choice and stay
  delete from mymeal.fasting_days where profile_id = r.id and kind in ('weekday', 'date');
  if p_fasting_type is not null then
    insert into mymeal.fasting_days (profile_id, kind, weekday, fasting_type) select r.id, 'weekday', d, p_fasting_type from unnest(coalesce(p_weekdays, '{}')) d;
    insert into mymeal.fasting_days (profile_id, kind, on_date, fasting_type) select r.id, 'date', d, p_fasting_type from unnest(coalesce(p_dates, '{}')) d;
  end if;
  update mymeal.households set answers_version = answers_version + 1 where id = r.household_id;
  if v_before is distinct from (select picture from mymeal.health_picture(r.household_id) where profile_id = r.id) then
    update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
      where p.household_id = r.household_id and p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
        and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id where x.plan_id = p.id and e.profile_id = r.id);
  end if;
end;
$$;

create function mymeal.admin_team() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_team') then raise exception 'not allowed to manage the team' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'email', au.email, 'role', u.admin_role,
                  'active', u.active, 'lastSignIn', au.last_sign_in_at) order by u.active desc, u.full_name, au.email), '[]')
                from mymeal.users u join auth.users au on au.id = u.id where u.role = 'admin'),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('email', email, 'role', admin_role, 'expiresAt', expires_at) order by created_at desc), '[]')
                from mymeal.staff_invites where used_at is null and expires_at > now()));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_customers()', 'admin_home(uuid)', 'admin_save_home(uuid,text,text,text,text,text[],text[],text[],text,boolean)',
    'admin_create_home(text,text,text,text,text[],text[],text[])', 'admin_add_member(uuid,text)', 'admin_remove_member(uuid,text)',
    'admin_reveal_member(uuid,text)', 'admin_save_member(uuid,text,jsonb,text[],text[],text[],text[],smallint[],date[],text)', 'admin_team()'] loop
    execute format('revoke all on function mymeal.%s from public, anon', f);
    execute format('grant execute on function mymeal.%s to authenticated, service_role', f);
  end loop;
end $$;

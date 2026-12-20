-- Spec 002 / 0002: helper functions, audited health read, safety triggers, grants and row-level security.

-- ---------- helpers (security definer so policies do not recurse into RLS) ----------
create function mymeal.my_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select role from mymeal.users where id = auth.uid()
$$;

create function mymeal.my_admin_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select admin_role from mymeal.users where id = auth.uid()
$$;

-- true for any admin when roles is null, else only for the listed admin sub-roles
create function mymeal.is_admin(roles text[] default null) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.users
    where id = auth.uid() and role = 'admin' and (roles is null or admin_role = any (roles))
  )
$$;

create function mymeal.my_households() returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select id from mymeal.households where owner_id = auth.uid()
$$;

create function mymeal.cook_households(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select household_id from mymeal.assignments where cook_id = auth.uid() and status = any (statuses)
$$;

create function mymeal.cook_profile_ids(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select hp.id from mymeal.health_profiles hp
  join mymeal.assignments a on a.household_id = hp.household_id
  where a.cook_id = auth.uid() and a.status = any (statuses)
$$;

create function mymeal.can_review_health() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.users
    where id = auth.uid() and (role = 'dietitian' or admin_role in ('super_admin', 'ai_quality'))
  )
$$;

create function mymeal.can_read_payments() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select mymeal.is_admin(array['super_admin', 'operations', 'support'])
$$;

-- ---------- the only way staff read a health profile (AC-RLS-06, 08) ----------
create function mymeal.read_health_profile(p_profile_id uuid, p_reason text)
returns mymeal.health_profiles
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_role text;
  v_admin text;
  r mymeal.health_profiles;
begin
  select role, admin_role into v_role, v_admin from mymeal.users where id = auth.uid();
  if not (v_role = 'dietitian' or v_admin in ('super_admin', 'ai_quality')) then
    raise exception 'not allowed to read health profiles' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to read a health profile' using errcode = 'invalid_parameter_value';
  end if;
  select * into r from mymeal.health_profiles where id = p_profile_id;
  if not found then
    raise exception 'profile not found' using errcode = 'no_data_found';
  end if;
  insert into mymeal.audit_log (actor_id, actor_role, subject_profile_id, subject_household_id, action, reason)
  values (auth.uid(), coalesce(v_admin, v_role), r.id, r.household_id, 'read_health_profile', btrim(p_reason));
  return r;
end;
$$;

-- ---------- dietitian gate (AC-RLS-09, SAF-05) ----------
create function mymeal.gate_plan_status() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_latest text;
begin
  if new.medical_flag
     and new.status in ('confirmed', 'in_progress', 'completed')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select decision into v_latest from mymeal.dietitian_reviews
      where plan_id = new.id order by created_at desc limit 1;
    if v_latest is distinct from 'approved' then
      raise exception 'a medically flagged plan needs dietitian approval before it can be %', new.status
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger meal_plans_dietitian_gate before insert or update of status on mymeal.meal_plans
  for each row execute function mymeal.gate_plan_status();

create function mymeal.gate_assignment_plan() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_flag boolean;
  v_status text;
begin
  if new.plan_id is not null then
    select medical_flag, status into v_flag, v_status from mymeal.meal_plans where id = new.plan_id;
    if v_flag and v_status not in ('confirmed', 'in_progress', 'completed') then
      raise exception 'no cook can be assigned from a medical plan that is not confirmed'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger assignments_dietitian_gate before insert or update of plan_id on mymeal.assignments
  for each row execute function mymeal.gate_assignment_plan();

-- ---------- privileges ----------
grant usage on schema mymeal to authenticated, service_role;
grant select, insert, update, delete on all tables in schema mymeal to authenticated;
grant all on all tables in schema mymeal to service_role;
-- append-only: nobody signed in can change or remove log rows
revoke update, delete, truncate on mymeal.audit_log, mymeal.validation_log, mymeal.meal_status_events from authenticated;
revoke insert on mymeal.audit_log, mymeal.validation_log from authenticated;   -- written by functions and the server only

revoke execute on all functions in schema mymeal from public;
grant execute on all functions in schema mymeal to authenticated, service_role;

-- ---------- row-level security ----------
alter table mymeal.users enable row level security;
alter table mymeal.households enable row level security;
alter table mymeal.household_addresses enable row level security;
alter table mymeal.health_profiles enable row level security;
alter table mymeal.allergies enable row level security;
alter table mymeal.nutrition_targets enable row level security;
alter table mymeal.food_preferences enable row level security;
alter table mymeal.fasting_days enable row level security;
alter table mymeal.member_meals enable row level security;
alter table mymeal.ingredients enable row level security;
alter table mymeal.recipes enable row level security;
alter table mymeal.recipe_ingredients enable row level security;
alter table mymeal.meal_plans enable row level security;
alter table mymeal.meals enable row level security;
alter table mymeal.dietitian_reviews enable row level security;
alter table mymeal.validation_log enable row level security;
alter table mymeal.cook_profiles enable row level security;
alter table mymeal.availability enable row level security;
alter table mymeal.assignments enable row level security;
alter table mymeal.change_requests enable row level security;
alter table mymeal.meal_status_events enable row level security;
alter table mymeal.consumption_logs enable row level security;
alter table mymeal.subscriptions enable row level security;
alter table mymeal.payments enable row level security;
alter table mymeal.invoices enable row level security;
alter table mymeal.notifications enable row level security;
alter table mymeal.audit_log enable row level security;

-- users
create policy users_select on mymeal.users for select to authenticated
  using (id = auth.uid() or mymeal.is_admin());

-- households and addresses
create policy households_select on mymeal.households for select to authenticated
  using (owner_id = auth.uid() or mymeal.is_admin()
         or id in (select mymeal.cook_households(array['requested', 'accepted', 'active'])));
create policy households_insert on mymeal.households for insert to authenticated
  with check (owner_id = auth.uid() and mymeal.my_role() = 'customer');
create policy households_update on mymeal.households for update to authenticated
  using (owner_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations']))
  with check (owner_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations']));

create policy addresses_select on mymeal.household_addresses for select to authenticated
  using (household_id in (select mymeal.my_households())
         or mymeal.is_admin(array['super_admin', 'operations', 'support'])
         or household_id in (select mymeal.cook_households(array['accepted', 'active'])));
create policy addresses_write on mymeal.household_addresses for all to authenticated
  using (household_id in (select mymeal.my_households()))
  with check (household_id in (select mymeal.my_households()));

-- health data: the household owner only. Staff go through read_health_profile().
create policy profiles_owner on mymeal.health_profiles for all to authenticated
  using (household_id in (select mymeal.my_households()))
  with check (household_id in (select mymeal.my_households()));

create policy allergies_owner on mymeal.allergies for all to authenticated
  using (profile_id in (select id from mymeal.health_profiles))
  with check (profile_id in (select id from mymeal.health_profiles));
create policy targets_owner_read on mymeal.nutrition_targets for select to authenticated
  using (profile_id in (select id from mymeal.health_profiles));
create policy preferences_owner on mymeal.food_preferences for all to authenticated
  using (profile_id in (select id from mymeal.health_profiles))
  with check (profile_id in (select id from mymeal.health_profiles));

-- a cook sees fasting days and who eats which meal, nothing else about a person (FR-COOK-21)
create policy fasting_owner on mymeal.fasting_days for all to authenticated
  using (profile_id in (select id from mymeal.health_profiles))
  with check (profile_id in (select id from mymeal.health_profiles));
create policy fasting_cook_read on mymeal.fasting_days for select to authenticated
  using (profile_id in (select mymeal.cook_profile_ids(array['accepted', 'active'])));
create policy member_meals_owner on mymeal.member_meals for all to authenticated
  using (profile_id in (select id from mymeal.health_profiles))
  with check (profile_id in (select id from mymeal.health_profiles));
create policy member_meals_cook_read on mymeal.member_meals for select to authenticated
  using (profile_id in (select mymeal.cook_profile_ids(array['accepted', 'active'])));

-- reference data
create policy ingredients_read on mymeal.ingredients for select to authenticated using (true);
create policy ingredients_write on mymeal.ingredients for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'ai_quality']))
  with check (mymeal.is_admin(array['super_admin', 'ai_quality']));

-- plans and meals
create policy plans_select on mymeal.meal_plans for select to authenticated
  using (household_id in (select mymeal.my_households())
         or mymeal.is_admin() or mymeal.my_role() = 'dietitian'
         or household_id in (select mymeal.cook_households(array['requested', 'accepted', 'active'])));
create policy plans_write on mymeal.meal_plans for all to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations']))
  with check (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations']));

create policy meals_select on mymeal.meals for select to authenticated
  using (plan_id in (select id from mymeal.meal_plans));
create policy meals_owner_write on mymeal.meals for all to authenticated
  using (plan_id in (select id from mymeal.meal_plans where household_id in (select mymeal.my_households())))
  with check (plan_id in (select id from mymeal.meal_plans where household_id in (select mymeal.my_households())));
create policy meals_cook_update on mymeal.meals for update to authenticated
  using (plan_id in (select id from mymeal.meal_plans
                     where household_id in (select mymeal.cook_households(array['accepted', 'active']))))
  with check (plan_id in (select id from mymeal.meal_plans
                          where household_id in (select mymeal.cook_households(array['accepted', 'active']))));

-- a recipe is visible only through a meal the caller can see (cook: assigned meals only)
create policy recipes_select on mymeal.recipes for select to authenticated
  using (exists (select 1 from mymeal.meals m where m.recipe_id = recipes.id)
         or mymeal.is_admin() or mymeal.my_role() = 'dietitian');
create policy recipes_write on mymeal.recipes for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'ai_quality']))
  with check (mymeal.is_admin(array['super_admin', 'ai_quality']));
create policy recipe_ingredients_select on mymeal.recipe_ingredients for select to authenticated
  using (recipe_id in (select id from mymeal.recipes));
create policy recipe_ingredients_write on mymeal.recipe_ingredients for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'ai_quality']))
  with check (mymeal.is_admin(array['super_admin', 'ai_quality']));

-- dietitian gate data
create policy reviews_select on mymeal.dietitian_reviews for select to authenticated
  using (mymeal.can_review_health());
create policy reviews_insert on mymeal.dietitian_reviews for insert to authenticated
  with check (mymeal.can_review_health() and reviewer_id = auth.uid());

-- logs
create policy validation_log_select on mymeal.validation_log for select to authenticated
  using (mymeal.is_admin());
create policy audit_log_select on mymeal.audit_log for select to authenticated
  using (mymeal.is_admin(array['super_admin']));
create policy status_events_select on mymeal.meal_status_events for select to authenticated
  using (meal_id in (select id from mymeal.meals));
create policy status_events_insert on mymeal.meal_status_events for insert to authenticated
  with check (actor_id = auth.uid() and meal_id in (select id from mymeal.meals));

-- cooks
create policy cook_profiles_select on mymeal.cook_profiles for select to authenticated
  using (user_id = auth.uid() or mymeal.is_admin());
create policy cook_profiles_insert on mymeal.cook_profiles for insert to authenticated
  with check (user_id = auth.uid() and verification_status = 'submitted' and mymeal.my_role() = 'cook');
create policy cook_profiles_update_own on mymeal.cook_profiles for update to authenticated
  using (user_id = auth.uid() and verification_status = 'submitted')
  with check (user_id = auth.uid() and verification_status = 'submitted');
create policy cook_profiles_admin on mymeal.cook_profiles for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));
create policy availability_own on mymeal.availability for all to authenticated
  using (cook_id = auth.uid()) with check (cook_id = auth.uid());
create policy availability_admin_read on mymeal.availability for select to authenticated
  using (mymeal.is_admin());

-- assignments: only an admin writes (AC-RLS-05)
create policy assignments_select on mymeal.assignments for select to authenticated
  using (household_id in (select mymeal.my_households()) or cook_id = auth.uid() or mymeal.is_admin());
create policy assignments_admin_write on mymeal.assignments for all to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));

create policy change_requests_select on mymeal.change_requests for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin());
create policy change_requests_insert on mymeal.change_requests for insert to authenticated
  with check (requested_by = auth.uid() and household_id in (select mymeal.my_households()));
create policy change_requests_admin_update on mymeal.change_requests for update to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));

-- consumption: the household owner only
create policy consumption_owner on mymeal.consumption_logs for all to authenticated
  using (profile_id in (select id from mymeal.health_profiles))
  with check (profile_id in (select id from mymeal.health_profiles));

-- money
create policy subscriptions_select on mymeal.subscriptions for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.can_read_payments());
create policy subscriptions_insert on mymeal.subscriptions for insert to authenticated
  with check (household_id in (select mymeal.my_households()) and status = 'pending_payment');
create policy subscriptions_admin_update on mymeal.subscriptions for update to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']))
  with check (mymeal.is_admin(array['super_admin', 'operations']));
create policy payments_select on mymeal.payments for select to authenticated
  using (mymeal.can_read_payments()
         or subscription_id in (select id from mymeal.subscriptions where household_id in (select mymeal.my_households())));
create policy invoices_select on mymeal.invoices for select to authenticated
  using (payment_id in (select id from mymeal.payments));

create policy notifications_own on mymeal.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_mark_read on mymeal.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

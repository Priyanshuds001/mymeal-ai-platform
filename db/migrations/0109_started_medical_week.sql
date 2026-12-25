-- MYAI-004: nothing ever sets a plan to in_progress, so the rule "a medical plan that has started cannot be changed by the customer"
-- never applied: one portion change sent the running week back to review and the cook lost every remaining meal, today's included.
-- A confirmed week counts as started from its first day.

CREATE OR REPLACE FUNCTION mymeal.set_portion(p_meal uuid, p_profile uuid, p_portion numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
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
  if v.medical_flag and (v.status in ('in_progress', 'completed') or (v.status = 'confirmed' and v.start_date <= mymeal.india_today())) then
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
$function$;

CREATE OR REPLACE FUNCTION mymeal.choose_swap(p_offer uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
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
  if v.medical_flag and (v.status in ('in_progress', 'completed') or (v.status = 'confirmed' and v.start_date <= mymeal.india_today())) then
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
  update mymeal.meals set recipe_id = o.recipe_id, engine_version = (select engine_version from mymeal.recipes where id = o.recipe_id),
    prompt_version = (select prompt_version from mymeal.recipes where id = o.recipe_id), checked_at = o.created_at,   -- checked when the offer was made, not when it was picked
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
$function$;

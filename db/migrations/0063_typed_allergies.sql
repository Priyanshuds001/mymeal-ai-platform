-- Spec 021. A typed allergy can be matched to allergen tags, to single ingredients, or both. An ingredient match is the allergen
-- 'ingredient:<id>', which the safety core reads. Every matched row keeps typed = true, so no household save deletes it.
create function mymeal.admin_pending_allergies() returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_out jsonb;
begin
  if not mymeal.is_clinical() then
    raise exception 'only a dietitian or the super admin can see these' using errcode = 'insufficient_privilege';
  end if;
  with w as (
    select a.id, a.profile_id, hp.household_id, hp.name, a.allergen, a.severity, a.created_at
    from mymeal.allergies a join mymeal.health_profiles hp on hp.id = a.profile_id
    where a.typed and not a.confirmed and mymeal.has_consent(a.profile_id)
  ), logged as (
    insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
    select auth.uid(), coalesce(u.admin_role, u.role), 'admin', x.profile_id, x.household_id, 'view_pending_allergies', 'typed allergies waiting', '{}'::jsonb
    from (select distinct profile_id, household_id from w) x cross join mymeal.users u where u.id = auth.uid()
  )
  select coalesce(jsonb_agg(jsonb_build_object('allergyId', w.id, 'code', mymeal.household_code(w.household_id),
    'name', split_part(btrim(w.name), ' ', 1), 'words', w.allergen, 'severity', w.severity) order by w.created_at), '[]') into v_out from w;
  return v_out;
end;
$$;

create function mymeal.admin_match_allergy(p_allergy_id uuid, p_allergens text[], p_ingredients text[], p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  a mymeal.allergies;
  hp mymeal.health_profiles;
  t text;
  v_all text[] := '{}';
  i integer;
begin
  if not mymeal.is_clinical() then
    raise exception 'only a dietitian or the super admin can map allergies' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'give a reason' using errcode = 'invalid_parameter_value';
  end if;
  foreach t in array coalesce(p_allergens, '{}') loop
    t := lower(btrim(coalesce(t, '')));
    if not exists (select 1 from mymeal.allergen_tags where tag = t) then
      raise exception 'unknown allergen tag: %', t using errcode = 'invalid_parameter_value';
    end if;
    if not t = any (v_all) then v_all := v_all || t; end if;
  end loop;
  foreach t in array coalesce(p_ingredients, '{}') loop
    if not exists (select 1 from mymeal.ingredients where id = t) then
      raise exception 'unknown ingredient' using errcode = 'invalid_parameter_value';
    end if;
    if not ('ingredient:' || t) = any (v_all) then v_all := v_all || ('ingredient:' || t); end if;
  end loop;
  if cardinality(v_all) = 0 then
    raise exception 'choose at least one allergen or ingredient' using errcode = 'invalid_parameter_value';
  end if;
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
  update mymeal.allergies set allergen = v_all[1], confirmed = true, typed_text = a.allergen where id = a.id;
  for i in 2 .. cardinality(v_all) loop
    insert into mymeal.allergies (profile_id, allergen, severity, typed, confirmed, typed_text)
    values (a.profile_id, v_all[i], a.severity, true, true, a.allergen);
  end loop;
  insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
  values (hp.household_id, hp.id, 'allergies', 'now', 'health', auth.uid());
  -- AC-ALG-07: weeks already confirmed with this person in them are checked again
  update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
    where p.household_id = hp.household_id and p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
      and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id where x.plan_id = p.id and e.profile_id = hp.id);
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  select auth.uid(), coalesce(u.admin_role, u.role), 'admin', hp.id, hp.household_id, 'admin_map_allergy', btrim(p_reason),
         jsonb_build_object('allergy_id', a.id, 'tags', to_jsonb(v_all))
  from mymeal.users u where u.id = auth.uid();
end;
$$;

-- the older tags-only call added rows that a household save deleted; it now goes the same way
create or replace function mymeal.admin_map_allergy(p_allergy_id uuid, p_allergens text[], p_reason text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  select mymeal.admin_match_allergy(p_allergy_id, p_allergens, '{}', p_reason);
$$;

revoke all on function mymeal.admin_pending_allergies(), mymeal.admin_match_allergy(uuid, text[], text[], text) from public, anon, authenticated;
grant execute on function mymeal.admin_pending_allergies(), mymeal.admin_match_allergy(uuid, text[], text[], text) to authenticated;

-- Spec 004 AC-ONB-40: when staff save a person, anyone under 18 needs a date of birth, as in the customer's own form (AC-ONB-38).
-- Someone with no age at all counts as a child when they are the customer's child or their goal is healthy growth.
-- The function is the one from 0082 with that check added. Tested by db/tests/admin_birth_date.test.sql.
-- Never edit this file after it is applied; add a new migration instead.

create or replace function mymeal.admin_save_member(p_profile uuid, p_reason text, p_basics jsonb, p_conditions text[], p_typed_conditions text[],
  p_allergies text[], p_typed_allergies text[], p_weekdays smallint[], p_dates date[], p_fasting_type text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.health_profiles; v_household uuid; v_old jsonb; v_new jsonb; v_before text; v_after text;
begin
  select household_id into v_household from mymeal.health_profiles where id = p_profile;
  v_old := mymeal.health_facts(v_household);
  select jsonb_build_array(
      (select picture from mymeal.health_picture(v_household) where profile_id = p_profile),
      (select jsonb_agg(jsonb_build_array(kind, on_date, weekday, fasting_type) order by kind, on_date, weekday) from mymeal.fasting_days where profile_id = p_profile))::text
    into v_before;
  -- the permission check is in the edit itself
  perform mymeal.admin_save_member_write(p_profile, p_reason, p_basics, p_conditions, p_typed_conditions, p_allergies,
    p_typed_allergies, p_weekdays, p_dates, p_fasting_type);
  -- AC-ONB-40: a typed age never goes up, so a child needs a date of birth; with a date, an old typed age is dropped
  select * into r from mymeal.health_profiles where id = p_profile;
  if r.birth_date is null and (r.age_years < 18 or (r.age_years is null and (r.relation = 'child' or r.goal = 'healthy_growth'))) then
    raise exception 'give their date of birth. It is needed for anyone under 18' using errcode = 'check_violation';
  end if;
  update mymeal.health_profiles set age_years = null where id = p_profile and birth_date is not null and age_years is not null;
  v_new := mymeal.health_facts(v_household);
  perform set_config('mymeal.keep_health_stamp', 'on', true);
  update mymeal.health_profiles h set health_changed_at = (v_old -> h.id::text ->> 'at')::timestamptz
    where h.household_id = v_household and v_new -> h.id::text -> 'facts' = v_old -> h.id::text -> 'facts';
  perform set_config('mymeal.keep_health_stamp', '', true);
  select jsonb_build_array(
      (select picture from mymeal.health_picture(v_household) where profile_id = p_profile),
      (select jsonb_agg(jsonb_build_array(kind, on_date, weekday, fasting_type) order by kind, on_date, weekday) from mymeal.fasting_days where profile_id = p_profile))::text
    into v_after;
  if v_before is distinct from v_after then
    perform mymeal._admin_audit('edit_member_health', v_household, p_profile, p_reason);
  end if;
end;
$$;

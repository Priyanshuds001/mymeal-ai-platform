-- Spec 026 AC-SF-06: an admin's edit marked every meal of that person unchecked even when no food rule had changed, so a plan
-- held for a new condition could only be rejected. The edit now keeps the check time as the customer's own save does (0056).
alter function mymeal.admin_save_member(uuid, text, jsonb, text[], text[], text[], text[], smallint[], date[], text)
  rename to admin_save_member_write;
revoke all on function mymeal.admin_save_member_write(uuid, text, jsonb, text[], text[], text[], text[], smallint[], date[], text)
  from public, anon, authenticated;

create function mymeal.admin_save_member(p_profile uuid, p_reason text, p_basics jsonb, p_conditions text[], p_typed_conditions text[],
  p_allergies text[], p_typed_allergies text[], p_weekdays smallint[], p_dates date[], p_fasting_type text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_household uuid; v_old jsonb; v_new jsonb;
begin
  select household_id into v_household from mymeal.health_profiles where id = p_profile;
  v_old := mymeal.health_facts(v_household);
  -- the permission check and the audit entry are in the edit itself
  perform mymeal.admin_save_member_write(p_profile, p_reason, p_basics, p_conditions, p_typed_conditions, p_allergies,
    p_typed_allergies, p_weekdays, p_dates, p_fasting_type);
  v_new := mymeal.health_facts(v_household);
  perform set_config('mymeal.keep_health_stamp', 'on', true);
  update mymeal.health_profiles h set health_changed_at = (v_old -> h.id::text ->> 'at')::timestamptz
    where h.household_id = v_household and v_new -> h.id::text -> 'facts' = v_old -> h.id::text -> 'facts';
  perform set_config('mymeal.keep_health_stamp', '', true);
end;
$$;
revoke all on function mymeal.admin_save_member(uuid, text, jsonb, text[], text[], text[], text[], smallint[], date[], text) from public, anon;
grant execute on function mymeal.admin_save_member(uuid, text, jsonb, text[], text[], text[], text[], smallint[], date[], text) to authenticated, service_role;

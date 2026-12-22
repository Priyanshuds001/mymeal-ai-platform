-- Spec 020: what the screens need. One call records the whole home's answer, so it cannot be half saved; the AI configuration
-- screen reads the switch; saving that screen without changing the switch writes no audit line.
create function mymeal.set_household_ai_consent(p_household uuid, p_given boolean, p_version text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'not your household' using errcode = 'insufficient_privilege';
  end if;
  if p_given is null or coalesce(btrim(p_version), '') = '' then raise exception 'give the answer and the wording version' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.ai_consents (household_id, profile_id, action, version, recorded_by)
  select p_household, id, case when p_given then 'given' else 'withdrawn' end, p_version, auth.uid()
  from mymeal.health_profiles where household_id = p_household;
end;
$$;

create or replace function mymeal.set_model_planner(p_on boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  if p_on is null then raise exception 'give the switch' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.ai_settings set model_planner = p_on where only_row and model_planner is distinct from p_on;
  if found then perform mymeal._admin_audit('model_planner', null, null, 'AI model planning ' || case when p_on then 'on' else 'off' end); end if;
end;
$$;

create or replace function mymeal.admin_ai_config() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  return mymeal.plan_limits() || jsonb_build_object(
    'modelPlanner', (select model_planner from mymeal.ai_settings),
    'trialDays', (select trial_days from mymeal.billing_settings),
    'latest', (select jsonb_build_object('engine', engine_version, 'prompt', prompt_version, 'at', created_at)
                 from mymeal.meal_plans order by created_at desc limit 1));
end;
$$;

revoke all on function mymeal.set_household_ai_consent(uuid, boolean, text) from public, anon, authenticated;
grant execute on function mymeal.set_household_ai_consent(uuid, boolean, text) to authenticated;

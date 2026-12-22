-- Spec 018 part D (AC-ADX-15 to 18): the planner's limits and the weekly generation switch. A limit can only be made stricter than
-- built in, and the hard safety rules have columns that can hold nothing but "on".

create table mymeal.ai_settings (
  only_row boolean primary key default true check (only_row),
  plan_generation boolean not null default true,
  min_kcal_female integer not null default 1200 check (min_kcal_female between 1200 and 2000),
  min_kcal_male integer not null default 1500 check (min_kcal_male between 1500 and 2500),
  max_pace numeric not null default 0.75 check (max_pace between 0.25 and 0.75),
  review_above numeric not null default 0.5 check (review_above between 0 and 0.5),
  block_allergens boolean not null default true check (block_allergens),
  review_conditions boolean not null default true check (review_conditions)
);
insert into mymeal.ai_settings default values;
alter table mymeal.ai_settings enable row level security;
revoke all on mymeal.ai_settings from public, anon, authenticated;
grant all on mymeal.ai_settings to service_role;

-- the planner and the apps read the limits; nothing here is about a person
create function mymeal.plan_limits() returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select jsonb_build_object('generation', plan_generation, 'minKcalFemale', min_kcal_female, 'minKcalMale', min_kcal_male,
                            'maxPace', max_pace, 'reviewAbove', review_above) from mymeal.ai_settings
$$;

create function mymeal.admin_ai_config() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  return mymeal.plan_limits() || jsonb_build_object(
    'trialDays', (select trial_days from mymeal.billing_settings),
    'latest', (select jsonb_build_object('engine', engine_version, 'prompt', prompt_version, 'at', created_at)
                 from mymeal.meal_plans order by created_at desc limit 1));
end;
$$;

create function mymeal.admin_save_ai_config(p_generation boolean, p_female integer, p_male integer, p_pace numeric, p_review numeric, p_trial_days integer) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  if p_generation is null then raise exception 'give the generation switch' using errcode = 'invalid_parameter_value'; end if;
  if p_female is null or p_female not between 1200 and 2000 then raise exception 'give female calories from 1200 to 2000' using errcode = 'invalid_parameter_value'; end if;
  if p_male is null or p_male not between 1500 and 2500 then raise exception 'give male calories from 1500 to 2500' using errcode = 'invalid_parameter_value'; end if;
  if p_pace is null or p_pace not between 0.25 and 0.75 then raise exception 'give a pace limit from 0.25 to 0.75 kg' using errcode = 'invalid_parameter_value'; end if;
  if p_review is null or p_review not between 0 and 0.5 then raise exception 'give a review pace from 0 to 0.5 kg' using errcode = 'invalid_parameter_value'; end if;
  if p_trial_days is null or p_trial_days not between 1 and 60 then raise exception 'give trial days from 1 to 60' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.ai_settings set plan_generation = p_generation, min_kcal_female = p_female, min_kcal_male = p_male,
    max_pace = p_pace, review_above = p_review where only_row;
  update mymeal.billing_settings set trial_days = p_trial_days where only_row;
  perform mymeal._admin_audit('ai_config_saved', null, null, 'generation ' || case when p_generation then 'on' else 'off' end
    || ', calories ' || p_female || '/' || p_male || ', pace ' || p_pace || ', review above ' || p_review || ', trial ' || p_trial_days || ' days');
end;
$$;

revoke all on function mymeal.plan_limits(), mymeal.admin_ai_config(), mymeal.admin_save_ai_config(boolean, integer, integer, numeric, numeric, integer) from public, anon;
grant execute on function mymeal.plan_limits(), mymeal.admin_ai_config(), mymeal.admin_save_ai_config(boolean, integer, integer, numeric, numeric, integer) to authenticated, service_role;

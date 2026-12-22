-- Spec 020: the on/off switch for the AI model (off), a consent of its own for AI processing, a daily call limit, usage records
-- and the notes written for the dietitian. AI consent is kept apart from consent_records: the latest record there decides whether
-- a person's data may be used at all, so a "no" to AI must not be written into it.
alter table mymeal.ai_settings
  add column model_planner boolean not null default false,
  add column model_calls_per_day integer not null default 20 check (model_calls_per_day between 0 and 200);

create table mymeal.ai_consents (
  seq bigint generated always as identity primary key,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  action text not null check (action in ('given', 'withdrawn')),
  version text not null,
  recorded_by uuid not null,
  created_at timestamptz not null default now()
);
create table mymeal.model_call_counts (
  household_id uuid not null references mymeal.households (id) on delete cascade,
  day date not null,
  calls integer not null,
  primary key (household_id, day)
);
create table mymeal.model_usage (
  id bigint generated always as identity primary key,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  model text not null,
  prompt_version text not null,
  input_tokens integer not null,
  output_tokens integer not null,
  ms integer not null,
  outcome text not null,
  created_at timestamptz not null default now()
);
create table mymeal.plan_ai_notes (
  id bigint generated always as identity primary key,
  plan_id uuid not null references mymeal.meal_plans (id) on delete cascade,
  note text not null check (length(note) <= 1000),
  created_at timestamptz not null default now()
);

alter table mymeal.ai_consents enable row level security;
alter table mymeal.model_call_counts enable row level security;
alter table mymeal.model_usage enable row level security;
alter table mymeal.plan_ai_notes enable row level security;
revoke all on mymeal.ai_consents, mymeal.model_call_counts, mymeal.model_usage, mymeal.plan_ai_notes from public, anon, authenticated;
grant all on mymeal.ai_consents, mymeal.model_call_counts, mymeal.model_usage, mymeal.plan_ai_notes to service_role;
grant select on mymeal.ai_consents, mymeal.plan_ai_notes to authenticated;
create policy ai_consents_owner on mymeal.ai_consents for select to authenticated using (household_id in (select mymeal.my_households()));
-- AC-MOD-10: reviewers only, never the customer or the cook
create policy plan_ai_notes_reviewers on mymeal.plan_ai_notes for select to authenticated
  using (mymeal.is_admin(array['super_admin', 'ai_quality']) or (mymeal.my_role() = 'dietitian' and mymeal.is_active()));

create function mymeal.set_model_planner(p_on boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal._require_super();
  if p_on is null then raise exception 'give the switch' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.ai_settings set model_planner = p_on where only_row;
  perform mymeal._admin_audit('model_planner', null, null, 'AI model planning ' || case when p_on then 'on' else 'off' end);
end;
$$;

create function mymeal.set_ai_consent(p_profile uuid, p_given boolean, p_version text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_home uuid;
begin
  select household_id into v_home from mymeal.health_profiles where id = p_profile and household_id in (select mymeal.my_households());
  if v_home is null then raise exception 'not your household' using errcode = 'insufficient_privilege'; end if;
  if p_given is null or coalesce(btrim(p_version), '') = '' then raise exception 'give the answer and the wording version' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.ai_consents (household_id, profile_id, action, version, recorded_by)
  values (v_home, p_profile, case when p_given then 'given' else 'withdrawn' end, p_version, auth.uid());
end;
$$;

-- AC-MOD-04, 15: what the planner needs before it may call a model
create function mymeal.model_access(p_household uuid, p_version text) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role' and p_household not in (select mymeal.my_households()) then
    raise exception 'not your household' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'on', (select model_planner from mymeal.ai_settings),
    'consented', coalesce((
      select jsonb_agg(h.id) from mymeal.health_profiles h
      where h.household_id = p_household
        and (select c.action = 'given' and c.version = p_version from mymeal.ai_consents c where c.profile_id = h.id order by c.seq desc limit 1)), '[]'::jsonb));
end;
$$;

-- AC-MOD-14: counts one call against today's limit, in one statement so two requests cannot both take the last one
create function mymeal.take_model_call(p_household uuid) returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_limit integer; v_calls integer;
begin
  select model_calls_per_day into v_limit from mymeal.ai_settings;
  if v_limit < 1 then return false; end if;
  insert into mymeal.model_call_counts as c (household_id, day, calls) values (p_household, mymeal.india_today(), 1)
  on conflict (household_id, day) do update set calls = c.calls + 1 where c.calls < v_limit
  returning calls into v_calls;
  return v_calls is not null;
end;
$$;

revoke all on function mymeal.set_model_planner(boolean), mymeal.set_ai_consent(uuid, boolean, text), mymeal.model_access(uuid, text), mymeal.take_model_call(uuid) from public, anon, authenticated;
grant execute on function mymeal.set_model_planner(boolean), mymeal.set_ai_consent(uuid, boolean, text), mymeal.model_access(uuid, text) to authenticated;
grant execute on function mymeal.model_access(uuid, text), mymeal.take_model_call(uuid) to service_role;

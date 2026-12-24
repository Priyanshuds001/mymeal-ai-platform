-- Spec 030: the answers to the dietitian's fixed questions, and a daily limit on model calls for the whole platform.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

create table mymeal.diet_answers (
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  question_id text not null,
  answer text not null,
  updated_at timestamptz not null default now(),
  primary key (profile_id, question_id)
);
alter table mymeal.diet_answers enable row level security;
revoke all on mymeal.diet_answers from public, anon, authenticated;
grant all on mymeal.diet_answers to service_role;
grant select on mymeal.diet_answers to authenticated;
create policy diet_answers_select on mymeal.diet_answers for select to authenticated
  using (household_id in (select mymeal.my_households())
         or mymeal.is_admin(array['super_admin', 'ai_quality'])
         or (mymeal.my_role() = 'dietitian' and mymeal.is_active()));
create policy active_only on mymeal.diet_answers as restrictive for all to authenticated using ((select mymeal.is_active()));

-- AC-DIE-09: fixed choices only. The same list as lib/ai/questions.ts (a test keeps them alike).
create function mymeal.diet_choices(p_question text) returns text[] language sql immutable set search_path = mymeal, pg_temp as $$
  select case p_question
    when 'pregnancy_stage' then array['first', 'second', 'third', 'unsure']
    when 'breastfeeding_months' then array['under_6', '6_to_12', 'over_12', 'unsure']
    when 'kidney_stage' then array['early', 'stage_3', 'late', 'dialysis', 'unsure']
    when 'diabetes_type' then array['type_1', 'type_2', 'gestational', 'prediabetes', 'unsure']
    when 'doctor_limit' then array['none', 'salt', 'fluid', 'both', 'unsure']
    when 'meal_times' then array['early', 'usual', 'late']
    when 'dislikes' then array['none', 'brinjal', 'okra', 'bottle_gourd', 'spinach', 'cabbage', 'cauliflower', 'pumpkin']
    when 'appetite' then array['small', 'average', 'large']
    when 'work_activity' then array['sitting', 'on_feet', 'heavy']
  end
$$;

create function mymeal.set_diet_answer(p_profile uuid, p_question text, p_answer text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_home uuid; v_choices text[] := mymeal.diet_choices(p_question);
begin
  select household_id into v_home from mymeal.health_profiles where id = p_profile and household_id in (select mymeal.my_households());
  if v_home is null or not mymeal.is_active() then raise exception 'not your household' using errcode = 'insufficient_privilege'; end if;
  if v_choices is null or p_answer is null
     or not (case when p_question = 'dislikes' then string_to_array(p_answer, ',') <@ v_choices else p_answer = any(v_choices) end)
     or p_answer = '' then
    raise exception 'choose one of the answers' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.diet_answers (profile_id, household_id, question_id, answer) values (p_profile, v_home, p_question, p_answer)
  on conflict (profile_id, question_id) do update set answer = excluded.answer, updated_at = now();
end;
$$;
revoke all on function mymeal.diet_choices(text), mymeal.set_diet_answer(uuid, text, text) from public, anon, authenticated;
grant execute on function mymeal.set_diet_answer(uuid, text, text) to authenticated;

select pg_temp.patch('mymeal.export_my_data(uuid)', '''consents'', (select',
  '''dietAnswers'', (select coalesce(jsonb_agg(jsonb_build_object(''memberId'', d.profile_id, ''question'', d.question_id, ''answer'', d.answer, ''on'', d.updated_at)), ''[]'') from mymeal.diet_answers d where d.household_id = p_household),
    ''consents'', (select');

-- AC-DIE-11: every turn of the tool loop counts, for the home and for the platform as a whole
alter table mymeal.ai_settings add column model_calls_per_day_all integer not null default 500 check (model_calls_per_day_all between 0 and 100000);
select pg_temp.patch('mymeal.take_model_call(uuid)', 'if v_limit < 1 then return false; end if;',
  'if v_limit < 1 then return false; end if;
  if (select coalesce(sum(calls), 0) from mymeal.model_call_counts where day = mymeal.india_today()) >= (select model_calls_per_day_all from mymeal.ai_settings) then return false; end if;');

-- AC-DIE-13: a swapped dish comes from the fixed list, so the meal takes that dish's planner name, not the old one
select pg_temp.patch('mymeal.choose_swap(uuid)', 'set recipe_id = o.recipe_id, checked_at = o.created_at,',
  'set recipe_id = o.recipe_id, engine_version = (select engine_version from mymeal.recipes where id = o.recipe_id),
    prompt_version = (select prompt_version from mymeal.recipes where id = o.recipe_id), checked_at = o.created_at,');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);

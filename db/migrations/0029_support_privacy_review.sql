-- 0029: fixes from the database review of 0028 (spec 013 part B).
-- Direct customer inserts into complaints stay allowed (0015 relies on them for its clock tests); raise_complaint is the path the app uses.

-- the length limit holds for every writer, not only raise_complaint
alter table mymeal.complaints add constraint complaints_detail_len check (detail is null or char_length(detail) <= 1000) not valid;
create index complaints_household_opened on mymeal.complaints (household_id, opened_at desc);

-- the erase job deletes users: these records must not block it
alter table mymeal.privacy_choices drop constraint privacy_choices_recorded_by_fkey, add constraint privacy_choices_recorded_by_fkey foreign key (recorded_by) references mymeal.users (id) on delete set null;
alter table mymeal.data_requests drop constraint data_requests_requested_by_fkey, add constraint data_requests_requested_by_fkey foreign key (requested_by) references mymeal.users (id) on delete set null;

-- append-only: a row may go only when its household is already gone (the cascade), at any trigger depth
create or replace function mymeal.privacy_choices_append_only() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from mymeal.households h where h.id = old.household_id) then return old; end if;
  raise exception 'consent records can only be added to' using errcode = 'insufficient_privilege';
end;
$$;

create or replace function mymeal.raise_complaint(p_household uuid, p_category text, p_meal text, p_detail text) returns bigint
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_detail text := btrim(coalesce(p_detail, ''));
  v_type text;
  v_id uuid;
  v_ticket bigint;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  v_type := case p_category
    when 'late_meal' then 'late_or_missed' when 'quality' then 'food_quality' when 'portion' then 'food_quality'
    when 'hygiene' then 'cook_behaviour' when 'allergy' then 'allergy_safety' when 'billing' then 'billing' when 'other' then 'other'
    else null end;
  if v_type is null then raise exception 'choose what it is about' using errcode = 'invalid_parameter_value', detail = 'category'; end if;
  if char_length(v_detail) < 10 or char_length(v_detail) > 1000 then
    raise exception 'say what happened in 10 to 1000 characters' using errcode = 'invalid_parameter_value', detail = 'detail';
  end if;
  if char_length(coalesce(p_meal, '')) > 80 then raise exception 'meal name is too long' using errcode = 'invalid_parameter_value', detail = 'meal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('complaint' || p_household::text, 0));   -- two taps at once cannot both pass the cap
  if (select count(*) from mymeal.complaints where household_id = p_household and status = 'open') >= 5 then
    raise exception 'you have several open complaints already' using errcode = 'check_violation', detail = 'too_many_open';
  end if;
  -- a listed allergen or a reaction word makes it a safety complaint, whatever category was chosen (AC-ACC-21); a missed one costs the 1-hour clock, so the list leans wide
  if v_detail ~* '\m(peanuts?|nuts?|tree nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|soya|sesame|mustard|reaction|rash|itch(y|ing)?|vomit(ed|ing)?|threw up|throw(ing)? up|puke|puking|sick|nausea|nauseous|diarrh(o)?ea|ill|allerg(y|ic|ies)|swelling|swollen|hives|breath(ing|e)?|anaphyla\w*|dizzy|faint(ed|ing)?|poison(ed|ing)?|hospital|doctor|ambulance|throat|tongue|stomach)\M' then
    v_type := 'allergy_safety';
  end if;
  insert into mymeal.complaints (household_id, type, detail, category, meal_label, opened_by)
    values (p_household, v_type, v_detail, p_category, nullif(btrim(coalesce(p_meal, '')), ''), auth.uid())
    returning id, ticket_no into v_id, v_ticket;
  if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_id; end if;
  return v_ticket;
end;
$$;

create or replace function mymeal.request_export(p_household uuid) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('export' || p_household::text, 0));
  select id into v_id from mymeal.data_requests where household_id = p_household and kind = 'export' and status = 'requested';
  if found then return v_id; end if;                                   -- asking twice is one request
  insert into mymeal.data_requests (household_id, kind, requested_by) values (p_household, 'export', auth.uid()) returning id into v_id;
  perform mymeal.audit_billing('export_requested', p_household);
  return v_id;
end;
$$;

-- the delete date is never before a paid period ends; a cancelled trial or unpaid checkout ends today and is not restored by cancel_delete
create or replace function mymeal.request_delete(p_household uuid) returns date
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_run date; v_sub uuid; v_paid date;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('delete' || p_household::text, 0));
  select run_after into v_run from mymeal.data_requests where household_id = p_household and kind = 'delete' and status = 'requested';
  if found then return v_run; end if;
  v_run := mymeal.india_today() + 14;
  insert into mymeal.data_requests (household_id, kind, requested_by, run_after) values (p_household, 'delete', auth.uid(), v_run);
  for v_sub in select id from mymeal.subscriptions where household_id = p_household and status in ('pending_payment', 'active', 'paused') for update loop
    perform mymeal.cancel_subscription(v_sub);                         -- the subscription ends (AC-ACC-28)
  end loop;
  select max(period_ends_on) into v_paid from mymeal.subscriptions where household_id = p_household and not is_trial;
  if v_paid is not null and v_paid > v_run then
    v_run := v_paid;
    update mymeal.data_requests set run_after = v_run where household_id = p_household and kind = 'delete' and status = 'requested';
  end if;
  perform mymeal.audit_billing('delete_requested', p_household, v_run::text);
  return v_run;
end;
$$;

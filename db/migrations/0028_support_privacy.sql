-- Spec 013 part B: Help and support, Raise a complaint, Privacy and data (AC-ACC-19 to 30). Never edit applied migrations; this one is new.
--
-- Complaints: the customer raises one through a function that maps the category to the type 007 already has, makes any complaint whose
-- text names an allergen or a reaction a safety complaint and puts it in the safety log at once, and caps open complaints. The customer
-- reads their own tickets through a function that returns a number, a category, a status word and the text they wrote, never a staff note.
-- Privacy: two new choices (meal photos, allergy notes to the cook) are append-only; the health-data consent stays in consent_records.
-- Data requests: an export or a delete is recorded with a waiting period; a delete can be cancelled until it runs. The job that makes the
-- export file, the email, and the erase after the waiting period are not part of this migration.

alter table mymeal.complaints
  add column ticket_no bigint generated always as identity,
  add column category text check (category in ('late_meal', 'quality', 'portion', 'hygiene', 'allergy', 'billing', 'other')),
  add column meal_label text check (meal_label is null or char_length(meal_label) <= 80);
create unique index complaints_ticket_no on mymeal.complaints (ticket_no);

create function mymeal.raise_complaint(p_household uuid, p_category text, p_meal text, p_detail text) returns bigint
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
  if (select count(*) from mymeal.complaints where household_id = p_household and status = 'open') >= 5 then
    raise exception 'you have several open complaints already' using errcode = 'check_violation', detail = 'too_many_open';
  end if;
  -- a listed allergen or a reaction word makes it a safety complaint, whatever category was chosen (AC-ACC-21)
  if v_detail ~* '\m(peanuts?|nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|sesame|reaction|rash|itch(y|ing)?|vomit(ed|ing)?|threw up|sick|nausea|nauseous|diarrh?oea|ill|allerg(y|ic|ies)|swelling|swollen|hives|breathing|anaphyla\w*)\M' then
    v_type := 'allergy_safety';
  end if;
  insert into mymeal.complaints (household_id, type, detail, category, meal_label, opened_by)
    values (p_household, v_type, v_detail, p_category, nullif(btrim(coalesce(p_meal, '')), ''), auth.uid())
    returning id, ticket_no into v_id, v_ticket;
  if v_type = 'allergy_safety' then update mymeal.complaints set in_safety_log = true where id = v_id; end if;
  return v_ticket;
end;
$$;

-- AC-ACC-23: only the customer's own tickets, and never the staff notes
create function mymeal.my_complaints(p_household uuid)
returns table (ticket_no bigint, category text, meal_label text, detail text, status_label text, opened_at timestamptz)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select c.ticket_no, coalesce(c.category, 'other'), c.meal_label, c.detail,
         case when c.status = 'closed' then 'Closed' when coalesce(array_length(c.notes, 1), 0) > 0 then 'In review' else 'New' end,
         c.opened_at
  from mymeal.complaints c
  where c.household_id = p_household and p_household in (select mymeal.my_households())
  order by c.opened_at desc
  limit 50;
$$;

-- ---------- AC-ACC-25: the two choices that are not the health-data consent ----------
create table mymeal.privacy_choices (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  choice text not null check (choice in ('meal_photos', 'share_notes')),
  is_on boolean not null,
  recorded_by uuid references mymeal.users (id),
  created_at timestamptz not null default now()
);
create index on mymeal.privacy_choices (household_id, choice, seq desc);
alter table mymeal.privacy_choices enable row level security;
create policy active_only on mymeal.privacy_choices as restrictive for all to authenticated using ((select mymeal.is_active()));
revoke all on mymeal.privacy_choices from public, anon, authenticated;
grant all on mymeal.privacy_choices to service_role;

-- a household that is removed takes its choices with it (the cascade); nothing else may change or remove a record
create function mymeal.privacy_choices_append_only() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'consent records can only be added to' using errcode = 'insufficient_privilege';
end;
$$;
create trigger privacy_choices_append_only before update or delete on mymeal.privacy_choices for each row execute function mymeal.privacy_choices_append_only();
create trigger privacy_choices_no_truncate before truncate on mymeal.privacy_choices for each statement execute function mymeal.privacy_choices_append_only();

create function mymeal.set_privacy_choice(p_household uuid, p_choice text, p_on boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if p_choice not in ('meal_photos', 'share_notes') or p_on is null then raise exception 'unknown choice' using errcode = 'invalid_parameter_value'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_household::text || p_choice, 0));
  if coalesce((select is_on from mymeal.privacy_choices where household_id = p_household and choice = p_choice order by seq desc limit 1),
              p_choice = 'share_notes') is distinct from p_on then       -- only a change is a new record
    insert into mymeal.privacy_choices (household_id, choice, is_on, recorded_by) values (p_household, p_choice, p_on, auth.uid());
  end if;
end;
$$;

-- the current value of each: meal photos start off, notes to the cook start on (the avoid list is always shared, AC-ACC-26)
create function mymeal.my_privacy(p_household uuid) returns table (meal_photos boolean, share_notes boolean)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((select is_on from mymeal.privacy_choices where household_id = p_household and choice = 'meal_photos' order by seq desc limit 1), false),
         coalesce((select is_on from mymeal.privacy_choices where household_id = p_household and choice = 'share_notes' order by seq desc limit 1), true)
  where p_household in (select mymeal.my_households());
$$;

-- ---------- AC-ACC-27 to 29: requests to export or delete ----------
create table mymeal.data_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  kind text not null check (kind in ('export', 'delete')),
  status text not null default 'requested' check (status in ('requested', 'cancelled', 'ready', 'done')),
  requested_by uuid references mymeal.users (id),
  requested_at timestamptz not null default now(),
  run_after date,
  closed_at timestamptz
);
create unique index data_requests_one_open on mymeal.data_requests (household_id, kind) where status = 'requested';
create index on mymeal.data_requests (status, run_after);
alter table mymeal.data_requests enable row level security;
create policy active_only on mymeal.data_requests as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy data_requests_select on mymeal.data_requests for select to authenticated using (household_id in (select mymeal.my_households()));
revoke all on mymeal.data_requests from public, anon, authenticated;
grant select on mymeal.data_requests to authenticated;
grant all on mymeal.data_requests to service_role;

create function mymeal.request_export(p_household uuid) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select id into v_id from mymeal.data_requests where household_id = p_household and kind = 'export' and status = 'requested';
  if found then return v_id; end if;                                   -- asking twice is one request
  insert into mymeal.data_requests (household_id, kind, requested_by) values (p_household, 'export', auth.uid()) returning id into v_id;
  perform mymeal.audit_billing('export_requested', p_household);
  return v_id;
end;
$$;

-- the waiting period is 14 days by default (spec 013 open question); a paid plan keeps service to the end of the period it paid for
create function mymeal.request_delete(p_household uuid) returns date
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_run date; v_sub uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select run_after into v_run from mymeal.data_requests where household_id = p_household and kind = 'delete' and status = 'requested';
  if found then return v_run; end if;
  v_run := mymeal.india_today() + 14;
  insert into mymeal.data_requests (household_id, kind, requested_by, run_after) values (p_household, 'delete', auth.uid(), v_run);
  for v_sub in select id from mymeal.subscriptions where household_id = p_household and status in ('pending_payment', 'active', 'paused') loop
    perform mymeal.cancel_subscription(v_sub);                         -- the subscription ends (AC-ACC-28)
  end loop;
  perform mymeal.audit_billing('delete_requested', p_household, v_run::text);
  return v_run;
end;
$$;

create function mymeal.cancel_delete(p_household uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.data_requests set status = 'cancelled', closed_at = now() where household_id = p_household and kind = 'delete' and status = 'requested';
  if not found then raise exception 'there is no delete request to cancel' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_billing('delete_cancelled', p_household);
end;
$$;

revoke all on function mymeal.raise_complaint(uuid, text, text, text), mymeal.my_complaints(uuid), mymeal.set_privacy_choice(uuid, text, boolean), mymeal.my_privacy(uuid),
  mymeal.request_export(uuid), mymeal.request_delete(uuid), mymeal.cancel_delete(uuid), mymeal.privacy_choices_append_only() from public, anon;
grant execute on function mymeal.raise_complaint(uuid, text, text, text), mymeal.my_complaints(uuid), mymeal.set_privacy_choice(uuid, text, boolean), mymeal.my_privacy(uuid),
  mymeal.request_export(uuid), mymeal.request_delete(uuid), mymeal.cancel_delete(uuid) to authenticated;

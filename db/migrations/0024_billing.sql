-- Spec 010 part B: plans, trial, payments, invoices. The platform keeps gateway references and a masked label only (AC-SUB-07).
-- Prices are rows, not code: with no active row a kind shows "Not available yet" (AC-SUB-01).

create table mymeal.plan_prices (
  kind text primary key check (kind in ('daily', 'weekly', 'monthly')),
  price_paise bigint not null check (price_paise > 0),
  active boolean not null default false
);
alter table mymeal.plan_prices enable row level security;
create policy plan_prices_read on mymeal.plan_prices for select to authenticated using (active);
revoke insert, update, delete, truncate on mymeal.plan_prices from authenticated;

-- one row of settings; enforce_access stays false until the gateway and prices are live, so no existing household is locked out
create table mymeal.billing_settings (
  only_row boolean primary key default true check (only_row),
  trial_days integer not null default 7 check (trial_days between 1 and 60),
  grace_days integer not null default 3 check (grace_days between 0 and 14),
  enforce_access boolean not null default false
);
insert into mymeal.billing_settings default values;
alter table mymeal.billing_settings enable row level security;
create policy billing_settings_read on mymeal.billing_settings for select to authenticated using (true);
revoke insert, update, delete, truncate on mymeal.billing_settings from authenticated;

-- gap-free invoice numbers: a counter row updated inside the paying transaction (a database sequence can leave gaps)
create table mymeal.invoice_counter (
  only_row boolean primary key default true check (only_row),
  last_number integer not null default 0
);
insert into mymeal.invoice_counter default values;
alter table mymeal.invoice_counter enable row level security;
revoke all on mymeal.invoice_counter from authenticated, anon;

-- each gateway event is processed once (AC-SUB-10)
create table mymeal.payment_events (
  event_id text primary key,
  subscription_id uuid references mymeal.subscriptions (id) on delete set null,
  outcome text not null,
  received_at timestamptz not null default now()
);
alter table mymeal.payment_events enable row level security;
revoke all on mymeal.payment_events from authenticated, anon;

alter table mymeal.subscriptions
  alter column plan_kind drop not null,
  add column is_trial boolean not null default false,
  add column period_ends_on date,
  add column next_plan_kind text check (next_plan_kind in ('daily', 'weekly', 'monthly')),
  add column paused_from date,
  add column credit_days integer not null default 0 check (credit_days >= 0),
  add column pending_amount_paise bigint check (pending_amount_paise > 0),
  add column payment_label text check (char_length(payment_label) <= 40),
  add column grace_until date,
  add constraint subscriptions_trial_has_no_plan check (not is_trial or plan_kind is null),
  add constraint subscriptions_paid_has_plan check (is_trial or plan_kind is not null);

-- AC-SUB-05: one open subscription per household. AC-SUB-03: one trial per household, ever.
create unique index subscriptions_one_open on mymeal.subscriptions (household_id) where status in ('pending_payment', 'active', 'paused');
create unique index subscriptions_one_trial on mymeal.subscriptions (household_id) where is_trial;
create unique index payments_one_capture on mymeal.payments (gateway_ref) where status = 'captured';

-- customers change a subscription only through the functions below; no admin screen moves money either
drop policy subscriptions_insert on mymeal.subscriptions;
drop policy subscriptions_admin_update on mymeal.subscriptions;
revoke insert, update, delete, truncate on mymeal.subscriptions, mymeal.payments, mymeal.invoices from authenticated;

create function mymeal.audit_billing(p_action text, p_household uuid, p_note text default null) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  insert into mymeal.audit_log (actor_id, actor_role, subject_household_id, action, reason)
  values (auth.uid(), (select coalesce(admin_role, role) from mymeal.users where id = auth.uid()), p_household, p_action, p_note);
$$;
revoke all on function mymeal.audit_billing(text, uuid, text) from public, anon, authenticated;

create function mymeal.period_days(p_kind text) returns integer language sql immutable as $$
  select case p_kind when 'daily' then 1 when 'weekly' then 7 when 'monthly' then 30 end
$$;

create function mymeal.next_invoice_number() returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  update mymeal.invoice_counter set last_number = last_number + 1 returning last_number into n;
  return 'INV-' || lpad(n::text, 4, '0');
end;
$$;
revoke all on function mymeal.next_invoice_number() from public, anon, authenticated;

-- ---------- customer functions ----------
-- AC-SUB-02, 03: a free trial, no payment
create function mymeal.start_trial(p_household uuid) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  s mymeal.billing_settings;
  v_id uuid;
  v_today date := mymeal.india_today();
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select * into s from mymeal.billing_settings;
  if exists (select 1 from mymeal.subscriptions where household_id = p_household and is_trial) then
    raise exception 'trial already used' using errcode = 'unique_violation', detail = 'trial_used';
  end if;
  if exists (select 1 from mymeal.subscriptions where household_id = p_household and status in ('pending_payment', 'active', 'paused')) then
    raise exception 'you already have a plan' using errcode = 'unique_violation', detail = 'plan_open';
  end if;
  insert into mymeal.subscriptions (household_id, status, is_trial, trial_ends_on, period_ends_on)
    values (p_household, 'active', true, v_today + s.trial_days, v_today + s.trial_days) returning id into v_id;
  perform mymeal.audit_billing('trial_started', p_household);
  return v_id;
end;
$$;

-- AC-SUB-08: the amount is read here, on the database side, never taken from the phone
create function mymeal.begin_checkout(p_household uuid, p_kind text) returns table (subscription_id uuid, amount_paise bigint)
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_price bigint;
  v_open mymeal.subscriptions;
  v_id uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('daily', 'weekly', 'monthly') then
    raise exception 'choose daily, weekly or monthly' using errcode = 'invalid_parameter_value';
  end if;
  select price_paise into v_price from mymeal.plan_prices where kind = p_kind and active;
  if v_price is null then raise exception 'this plan is not available yet' using errcode = 'check_violation', detail = 'not_available'; end if;

  select * into v_open from mymeal.subscriptions where household_id = p_household and status in ('pending_payment', 'active', 'paused') for update;
  if found then
    if v_open.status = 'pending_payment' then
      update mymeal.subscriptions set plan_kind = p_kind, pending_amount_paise = v_price where id = v_open.id;   -- trying again, or another plan
      return query select v_open.id, v_price;
      return;
    elsif v_open.is_trial and v_open.status = 'active' then
      update mymeal.subscriptions set status = 'cancelled', period_ends_on = mymeal.india_today() where id = v_open.id;   -- paying replaces the trial
    else
      raise exception 'you already have a plan' using errcode = 'unique_violation', detail = 'plan_open';
    end if;
  end if;
  insert into mymeal.subscriptions (household_id, status, plan_kind, pending_amount_paise)
    values (p_household, 'pending_payment', p_kind, v_price) returning id into v_id;
  perform mymeal.audit_billing('checkout_started', p_household, p_kind);
  return query select v_id, v_price;
end;
$$;

-- AC-SUB-18: a trial ends at once; a paid plan keeps service to the end of the paid period; nothing is refunded here
create function mymeal.cancel_subscription(p_subscription uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions;
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status not in ('pending_payment', 'active', 'paused') then
    raise exception 'this plan is already ended' using errcode = 'check_violation';
  end if;
  update mymeal.subscriptions set status = 'cancelled',
    period_ends_on = case when s.is_trial or s.status = 'pending_payment' then mymeal.india_today() else coalesce(s.period_ends_on, mymeal.india_today()) end
    where id = p_subscription;
  perform mymeal.audit_billing('subscription_cancelled', s.household_id);
end;
$$;

-- AC-SUB-16: pause stops billing; resume gives back one credit day per day paused (weekly and monthly)
create function mymeal.pause_subscription(p_subscription uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions;
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'active' then raise exception 'only an active plan can be paused' using errcode = 'check_violation'; end if;
  update mymeal.subscriptions set status = 'paused', paused_from = mymeal.india_today() where id = p_subscription;
  perform mymeal.audit_billing('subscription_paused', s.household_id);
end;
$$;

create function mymeal.resume_subscription(p_subscription uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions; v_days integer; v_today date := mymeal.india_today();
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'paused' then raise exception 'this plan is not paused' using errcode = 'check_violation'; end if;
  v_days := case when s.plan_kind in ('weekly', 'monthly') then greatest(0, v_today - s.paused_from) else 0 end;   -- never more than the days paused
  update mymeal.subscriptions set status = 'active', paused_from = null, credit_days = credit_days + v_days,
    period_ends_on = case when period_ends_on is null then null else period_ends_on + v_days end
    where id = p_subscription;
  perform mymeal.audit_billing('subscription_resumed', s.household_id);
end;
$$;

-- AC-SUB-17: a new kind from the next billing date; no money moves today
create function mymeal.change_plan(p_subscription uuid, p_kind text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions;
begin
  if p_kind is null or p_kind not in ('daily', 'weekly', 'monthly') then
    raise exception 'choose daily, weekly or monthly' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (select 1 from mymeal.plan_prices where kind = p_kind and active) then
    raise exception 'this plan is not available yet' using errcode = 'check_violation', detail = 'not_available';
  end if;
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status not in ('active', 'paused') or s.is_trial then raise exception 'choose a plan to pay for first' using errcode = 'check_violation'; end if;
  update mymeal.subscriptions set next_plan_kind = case when p_kind = s.plan_kind then null else p_kind end where id = p_subscription;
  perform mymeal.audit_billing('plan_change_requested', s.household_id, p_kind);
end;
$$;

-- ---------- server-only function: the signed webhook, after the server has checked the signature (AC-SUB-09) ----------
create function mymeal.record_payment_event(p_event_id text, p_subscription uuid, p_status text, p_amount_paise bigint, p_gateway_ref text, p_label text default null)
returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  s mymeal.subscriptions;
  st mymeal.billing_settings;
  v_payment uuid;
  v_today date := mymeal.india_today();
  v_end date;
  v_outcome text;
begin
  if not mymeal.is_service() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  if p_status not in ('captured', 'failed') then raise exception 'unknown payment status' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.payment_events (event_id, subscription_id, outcome) values (p_event_id, p_subscription, 'received') on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;                                              -- AC-SUB-10

  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found then update mymeal.payment_events set outcome = 'unknown_subscription' where event_id = p_event_id; return 'unknown_subscription'; end if;
  select * into st from mymeal.billing_settings;

  if p_status = 'failed' then
    insert into mymeal.payments (subscription_id, amount_paise, status, gateway_ref) values (p_subscription, greatest(p_amount_paise, 0), 'failed', p_gateway_ref);
    if s.status = 'active' and not s.is_trial then update mymeal.subscriptions set grace_until = coalesce(grace_until, v_today + st.grace_days) where id = s.id; end if;   -- AC-SUB-20
    v_outcome := 'failed';
  else
    begin
      insert into mymeal.payments (subscription_id, amount_paise, status, gateway_ref) values (p_subscription, p_amount_paise, 'captured', p_gateway_ref) returning id into v_payment;
    exception when unique_violation then
      update mymeal.payment_events set outcome = 'duplicate_capture' where event_id = p_event_id;   -- AC-SUB-12: no second period; left for refund review
      insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_duplicate_review', p_gateway_ref);
      return 'duplicate_capture';
    end;
    if s.pending_amount_paise is not null and s.status = 'pending_payment' and p_amount_paise <> s.pending_amount_paise then
      update mymeal.payment_events set outcome = 'amount_mismatch' where event_id = p_event_id;
      insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_amount_review', p_gateway_ref);
      return 'amount_mismatch';                                                              -- captured, but the plan is not switched on until someone looks
    end if;
    v_end := greatest(v_today, coalesce(s.period_ends_on, v_today)) + mymeal.period_days(coalesce(s.next_plan_kind, s.plan_kind, 'weekly'));
    update mymeal.subscriptions set status = 'active', period_ends_on = v_end, grace_until = null, pending_amount_paise = null,
      plan_kind = coalesce(next_plan_kind, plan_kind), next_plan_kind = null, payment_label = coalesce(left(p_label, 40), payment_label)
      where id = s.id;
    insert into mymeal.invoices (payment_id, invoice_number, gateway_ref) values (v_payment, mymeal.next_invoice_number(), p_gateway_ref);
    insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_captured', p_gateway_ref);
    v_outcome := 'captured';
  end if;
  update mymeal.payment_events set outcome = v_outcome where event_id = p_event_id;
  return v_outcome;
end;
$$;
revoke all on function mymeal.record_payment_event(text, uuid, text, bigint, text, text) from public, anon, authenticated;
grant execute on function mymeal.record_payment_event(text, uuid, text, bigint, text, text) to service_role;

-- AC-SUB-11 and AC-SUB-20: run by the server on a schedule
create function mymeal.expire_subscriptions() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  if not mymeal.is_service() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  update mymeal.subscriptions set status = 'expired'
    where (status = 'pending_payment' and created_at < now() - interval '24 hours')
       or (status = 'active' and is_trial and trial_ends_on < mymeal.india_today())
       or (status = 'active' and not is_trial and grace_until is not null and grace_until < mymeal.india_today());
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function mymeal.expire_subscriptions() from public, anon, authenticated;
grant execute on function mymeal.expire_subscriptions() to service_role;

-- ---------- AC-SUB-19: the confirm gate, in the database ----------
create function mymeal.require_service() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed'
     and auth.uid() is not null
     and (select enforce_access from mymeal.billing_settings)
     and not exists (
       select 1 from mymeal.subscriptions s
       where s.household_id = new.household_id
         and (s.status = 'active' or (s.status = 'cancelled' and s.period_ends_on >= mymeal.india_today()))
     ) then
    raise exception 'choose a plan to confirm a new week' using errcode = 'check_violation', detail = 'plan_needed';
  end if;
  return new;
end;
$$;
create trigger meal_plans_require_service before update on mymeal.meal_plans
  for each row execute function mymeal.require_service();

revoke all on function mymeal.start_trial(uuid), mymeal.begin_checkout(uuid, text), mymeal.cancel_subscription(uuid),
  mymeal.pause_subscription(uuid), mymeal.resume_subscription(uuid), mymeal.change_plan(uuid, text) from public, anon;
grant execute on function mymeal.start_trial(uuid), mymeal.begin_checkout(uuid, text), mymeal.cancel_subscription(uuid),
  mymeal.pause_subscription(uuid), mymeal.resume_subscription(uuid), mymeal.change_plan(uuid, text) to authenticated;

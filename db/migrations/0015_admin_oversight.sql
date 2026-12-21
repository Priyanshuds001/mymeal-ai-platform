-- Spec 007 part B: complaints, cook suspension, revealing health details with a reason, pause and cancel service,
-- and who may read the safety and audit logs (AC-ADM-25..33). Never edit applied migrations; this one is new.

-- ---------- complaints (AC-ADM-28) ----------
create table mymeal.complaints (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  cook_id uuid references mymeal.users (id),
  type text not null check (type in ('allergy_safety', 'food_quality', 'cook_behaviour', 'late_or_missed', 'billing', 'other')),
  priority text not null default 'normal' check (priority in ('safety', 'normal')),
  detail text,
  opened_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'closed')),
  in_safety_log boolean not null default false,
  notes text[] not null default '{}',
  opened_by uuid references mymeal.users (id),
  closed_by uuid references mymeal.users (id),
  closed_at timestamptz
);
create index on mymeal.complaints (household_id);
create index on mymeal.complaints (status, due_at);

-- priority and the response clock come from the type, never from the caller: 1 hour for allergy and safety, 24 hours for the rest
create function mymeal.set_complaint_clock() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  new.priority := case when new.type = 'allergy_safety' then 'safety' else 'normal' end;
  new.opened_at := coalesce(new.opened_at, now());
  new.due_at := new.opened_at + case when new.type = 'allergy_safety' then interval '1 hour' else interval '24 hours' end;
  if tg_op = 'INSERT' then
    new.status := 'open'; new.in_safety_log := false; new.notes := '{}'; new.closed_by := null; new.closed_at := null;
    new.opened_by := coalesce(auth.uid(), new.opened_by);
  end if;
  return new;
end;
$$;
create trigger complaints_clock before insert on mymeal.complaints
  for each row execute function mymeal.set_complaint_clock();

-- visits that lost their cook to a suspension are flagged so an admin can replace them (AC-ADM-30)
alter table mymeal.assignments add column needs_replacement boolean not null default false;

-- ---------- functions ----------
create function mymeal.close_complaint(p_complaint uuid, p_note text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_note text := btrim(coalesce(p_note, ''));
begin
  if not mymeal.can('manage_complaints') then
    raise exception 'not allowed to work on complaints' using errcode = 'insufficient_privilege';
  end if;
  if v_note = '' then raise exception 'add a note before closing' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.complaints
    set status = 'closed', notes = notes || v_note, closed_by = auth.uid(), closed_at = now()
    where id = p_complaint and status = 'open';
  if not found then raise exception 'no open complaint with that id' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('close_complaint', null, jsonb_build_object('complaint', p_complaint));
end;
$$;

create function mymeal.log_complaint_to_safety(p_complaint uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_complaints') then
    raise exception 'not allowed to work on complaints' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.complaints set in_safety_log = true where id = p_complaint and status = 'open';
  if not found then raise exception 'no open complaint with that id' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('complaint_to_safety_log', null, jsonb_build_object('complaint', p_complaint));
end;
$$;

-- suspend a cook pending review: no new homes, upcoming visits flagged for replacement; reversible with a reason (AC-ADM-30)
create function mymeal.suspend_cook(p_cook uuid, p_reason text, p_complaint uuid default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_profiles set suspended = true where user_id = p_cook;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  update mymeal.assignments set needs_replacement = true
    where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') >= mymeal.india_today();
  perform mymeal.audit_auth('suspend_cook', p_cook, jsonb_build_object('reason', v_reason, 'complaint', p_complaint));
end;
$$;

create function mymeal.reinstate_cook(p_cook uuid, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_profiles set suspended = false where user_id = p_cook;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  update mymeal.assignments set needs_replacement = false where cook_id = p_cook;
  perform mymeal.audit_auth('reinstate_cook', p_cook, jsonb_build_object('reason', v_reason));
end;
$$;

-- an admin reads one person's health profile with a reason; every read is audited (FR-ADM-09, AC-ADM-26).
-- AI quality and dietitians keep using read_health_profile from spec 002; operations and super admin use this.
create function mymeal.reveal_health(p_profile uuid, p_reason text) returns mymeal.health_profiles
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.health_profiles; v_reason text := btrim(coalesce(p_reason, '')); v_role text;
begin
  if not mymeal.can('reveal_health') then
    raise exception 'not allowed to reveal health details' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'a reason is required to see health details' using errcode = 'invalid_parameter_value'; end if;
  select * into r from mymeal.health_profiles where id = p_profile;
  if not found then raise exception 'profile not found' using errcode = 'no_data_found'; end if;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', r.id, r.household_id, 'reveal_health', v_reason);
  return r;
end;
$$;

-- pause or cancel a household's service from the customer profile (AC-ADM-25)
create function mymeal.set_service(p_household uuid, p_to text, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_reason text := btrim(coalesce(p_reason, '')); v_sub mymeal.subscriptions%rowtype; v_role text;
begin
  if not mymeal.can('view_customers') then
    raise exception 'not allowed to change a customer''s service' using errcode = 'insufficient_privilege';
  end if;
  if p_to not in ('paused', 'cancelled') then raise exception 'service can only be paused or cancelled' using errcode = 'invalid_parameter_value'; end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  select * into v_sub from mymeal.subscriptions where household_id = p_household order by created_at desc limit 1 for update;
  if not found then raise exception 'this household has no subscription' using errcode = 'no_data_found'; end if;
  if not ((v_sub.status = 'active' and p_to in ('paused', 'cancelled'))
       or (v_sub.status = 'paused' and p_to = 'cancelled')
       or (v_sub.status = 'pending_payment' and p_to = 'cancelled')) then
    raise exception 'service cannot go from % to %', v_sub.status, p_to using errcode = 'check_violation';
  end if;
  update mymeal.subscriptions set status = p_to where id = v_sub.id;
  if p_to = 'paused' then
    update mymeal.assignments set status = 'paused' where household_id = p_household and status = 'active';
  else
    update mymeal.assignments set status = 'cancelled' where household_id = p_household and status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused');
  end if;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', p_household, case when p_to = 'paused' then 'pause_service' else 'cancel_service' end, v_reason);
end;
$$;

-- ---------- row-level security ----------
alter table mymeal.complaints enable row level security;
create policy active_only on mymeal.complaints as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy complaints_select on mymeal.complaints for select to authenticated
  using (mymeal.can('manage_complaints') or mymeal.can('view_safety_log'));
create policy complaints_insert on mymeal.complaints for insert to authenticated
  with check (mymeal.can('manage_complaints') or household_id in (select mymeal.my_households()));
revoke all on mymeal.complaints from public, anon, authenticated;
grant select, insert on mymeal.complaints to authenticated;
grant all on mymeal.complaints to service_role;

-- the two logs: who may read them (AC-ADM-33). Nobody can change them; 0002 already revokes that.
drop policy validation_log_select on mymeal.validation_log;
create policy validation_log_select on mymeal.validation_log for select to authenticated
  using (mymeal.can('view_safety_log'));
drop policy audit_log_select on mymeal.audit_log;
create policy audit_log_select on mymeal.audit_log for select to authenticated
  using (mymeal.can('view_audit_log'));

revoke execute on function mymeal.set_complaint_clock() from public, anon, authenticated;
revoke execute on function
  mymeal.close_complaint(uuid, text), mymeal.log_complaint_to_safety(uuid), mymeal.suspend_cook(uuid, text, uuid),
  mymeal.reinstate_cook(uuid, text), mymeal.reveal_health(uuid, text), mymeal.set_service(uuid, text, text)
  from public, anon;
grant execute on function
  mymeal.close_complaint(uuid, text), mymeal.log_complaint_to_safety(uuid), mymeal.suspend_cook(uuid, text, uuid),
  mymeal.reinstate_cook(uuid, text), mymeal.reveal_health(uuid, text), mymeal.set_service(uuid, text, text)
  to authenticated, service_role;

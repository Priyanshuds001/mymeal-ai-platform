-- Spec 022: carry out an export or a deletion the customer asked for. Tested by db/tests/export_delete.test.sql.
-- A home that has paid cannot be removed (payments point at its subscription), so deletion empties it and leaves the record.
-- Served meals stay, without dish, eaters or reasons: a cook's pay is worked out from them.

alter table mymeal.households add column erased_at timestamptz;
alter table mymeal.data_requests add column files_to_remove text[] not null default '{}';
alter table mymeal.meals drop constraint meals_skip_reason_check;
alter table mymeal.meals add constraint meals_skip_reason_check check (skip_reason in ('skipped', 'paused', 'deletion'));

-- ---------- append-only records may be emptied only inside an erase ----------
-- the flag is honoured only for the database owner, which is what the security definer erase runs as
create or replace function mymeal.forbid_change() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if current_setting('mymeal.erasing', true) = 'on' and current_user not in ('authenticated', 'anon', 'service_role') then
    return coalesce(new, old);
  end if;
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op using errcode = 'insufficient_privilege';
end;
$$;

-- ---------- AC-DEL-02: from the request on, nothing new is cooked or planned ----------
-- the last day already paid for; before today when nothing is paid ahead
create function mymeal.paid_until(p_household uuid) returns date
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(max(period_ends_on), mymeal.india_today() - 1) from mymeal.subscriptions where household_id = p_household and not is_trial
$$;

create function mymeal.delete_asked(p_household uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.data_requests where household_id = p_household and kind = 'delete' and status = 'requested')
$$;

create function mymeal.delete_request_meals() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.household_id::text, 1));
  if tg_op = 'INSERT' then
    update mymeal.meals set status = 'skipped', skip_reason = 'deletion'
      where status = 'scheduled' and slot_date >= mymeal.india_today() and mymeal.before_cutoff(slot_date)
        and slot_date > mymeal.paid_until(new.household_id)
        and plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status <> 'rejected');
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, n || ' upcoming meal(s) are cancelled'); end if;
  elsif new.status = 'cancelled' then
    update mymeal.meals set status = 'scheduled', skip_reason = null
      where skip_reason = 'deletion' and slot_date >= mymeal.india_today() and mymeal.before_cutoff(slot_date)
        and plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status not in ('rejected', 'completed'));
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, n || ' meal(s) are back on'); end if;
  end if;
  return new;
end;
$$;
create trigger data_requests_stop_meals after insert on mymeal.data_requests
  for each row when (new.kind = 'delete') execute function mymeal.delete_request_meals();
create trigger data_requests_restore_meals after update of status on mymeal.data_requests
  for each row when (new.kind = 'delete' and old.status = 'requested' and new.status = 'cancelled') execute function mymeal.delete_request_meals();

create function mymeal.no_plan_while_deleting() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if mymeal.delete_asked(new.household_id) and new.start_date > mymeal.paid_until(new.household_id) then
    raise exception 'no plan is made while a delete request is open' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger meal_plans_not_while_deleting before insert on mymeal.meal_plans
  for each row execute function mymeal.no_plan_while_deleting();

-- ---------- export ----------
create function mymeal.export_my_data(p_household uuid) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_request uuid; v_out jsonb;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select id into v_request from mymeal.data_requests where household_id = p_household and kind = 'export' and status = 'requested' for update;
  if not found then raise exception 'ask for your data first' using errcode = 'no_data_found'; end if;

  -- every part names its columns or removes the staff ones: nothing is added to the file by adding a column
  select jsonb_build_object(
    'madeOn', mymeal.india_today(),
    'home', (select jsonb_build_object('name', h.name, 'flat', h.flat, 'area', h.area, 'whatsapp', h.whatsapp,
        'address', (select address_line from mymeal.household_addresses where household_id = h.id),
        'account', (select jsonb_build_object('name', u.full_name, 'phone', u.phone, 'email', a.email)
                    from mymeal.users u join auth.users a on a.id = u.id where u.id = h.owner_id))
      from mymeal.households h where h.id = p_household),
    'members', (select coalesce(jsonb_agg((to_jsonb(p) - 'household_id' - 'health_changed_at') || jsonb_build_object(
        'allergies', (select coalesce(jsonb_agg(jsonb_build_object('allergen', a.allergen, 'asTyped', a.typed_text, 'severity', a.severity)), '[]') from mymeal.allergies a where a.profile_id = p.id),
        'food', (select to_jsonb(f) - 'profile_id' from mymeal.food_preferences f where f.profile_id = p.id),
        'fasting', (select coalesce(jsonb_agg(to_jsonb(f) - 'profile_id'), '[]') from mymeal.fasting_days f where f.profile_id = p.id),
        'targets', (select coalesce(jsonb_agg(jsonb_build_object('kcal', t.kcal, 'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g, 'on', t.created_at)), '[]') from mymeal.nutrition_targets t where t.profile_id = p.id))), '[]')
      from mymeal.health_profiles p where p.household_id = p_household),
    'consents', (select coalesce(jsonb_agg(x order by x ->> 'on'), '[]') from (
        select jsonb_build_object('for', purpose, 'memberId', profile_id, 'action', action, 'version', version, 'on', created_at) x from mymeal.consent_records where household_id = p_household
        union all select jsonb_build_object('for', 'ai', 'memberId', profile_id, 'action', action, 'version', version, 'on', created_at) from mymeal.ai_consents where household_id = p_household
        union all select jsonb_build_object('for', choice, 'action', case when is_on then 'on' else 'off' end, 'on', created_at) from mymeal.privacy_choices where household_id = p_household) c),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('from', q.start_date, 'to', q.end_date, 'status', q.status,
        'meals', (select coalesce(jsonb_agg(jsonb_build_object('day', m.slot_date, 'slot', m.slot, 'status', m.status,
              'dish', (select r.name from mymeal.recipes r where r.id = m.recipe_id),
              'eaters', (select coalesce(jsonb_agg(jsonb_build_object('memberId', e.profile_id, 'portion', e.portion)), '[]') from mymeal.meal_eaters e where e.meal_id = m.id))
            order by m.slot_date, m.slot), '[]') from mymeal.meals m where m.plan_id = q.id)) order by q.start_date), '[]')
      from mymeal.meal_plans q where q.household_id = p_household),
    'eating', (select coalesce(jsonb_agg(to_jsonb(l) - 'id'), '[]') from mymeal.consumption_logs l
      where l.profile_id in (select id from mymeal.health_profiles where household_id = p_household)),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('mealDay', m.slot_date, 'taste', r.taste, 'quantity', r.quantity, 'tags', r.tags, 'comment', r.comment, 'cookStars', r.cook_stars)), '[]')
      from mymeal.meal_ratings r join mymeal.meals m on m.id = r.meal_id where r.household_id = p_household),
    'complaints', (select coalesce(jsonb_agg(jsonb_build_object('ticket', c.ticket_no, 'category', c.category, 'detail', c.detail, 'status', c.status, 'on', c.opened_at)), '[]')
      from mymeal.complaints c where c.household_id = p_household and c.opened_by = auth.uid()),
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('plan', s.plan_kind, 'status', s.status, 'trial', s.is_trial, 'paidTo', s.period_ends_on, 'since', s.created_at)), '[]')
      from mymeal.subscriptions s where s.household_id = p_household),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('amountPaise', y.amount_paise, 'status', y.status, 'on', y.created_at)), '[]')
      from mymeal.payments y join mymeal.subscriptions s on s.id = y.subscription_id where s.household_id = p_household),
    'invoices', (select coalesce(jsonb_agg(jsonb_build_object('number', i.invoice_number, 'on', i.issued_at)), '[]')
      from mymeal.invoices i join mymeal.payments y on y.id = i.payment_id join mymeal.subscriptions s on s.id = y.subscription_id where s.household_id = p_household)
  ) into v_out;

  update mymeal.data_requests set status = 'done', closed_at = now() where id = v_request;
  perform mymeal.audit_billing('export_downloaded', p_household);
  return v_out;
end;
$$;

-- ---------- the staff list ----------
create function mymeal.admin_data_requests() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations', 'support']), false) then
    raise exception 'not allowed to see data requests' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('requestId', r.id, 'code', mymeal.household_code(r.household_id), 'kind', r.kind,
      'status', r.status, 'askedOn', (r.requested_at at time zone 'Asia/Kolkata')::date, 'dueOn', r.run_after,
      'due', r.kind = 'delete' and r.status = 'requested' and r.run_after <= mymeal.india_today(),
      'files', r.files_to_remove) order by r.run_after nulls last, r.requested_at), '[]')
    from mymeal.data_requests r where r.status = 'requested' or cardinality(r.files_to_remove) > 0);
end;
$$;

-- ---------- AC-DEL-03 to 09: the erase ----------
-- returns the paths of the stored photos, which the admin server then removes: the database cannot delete stored files
create function mymeal.admin_erase_home(p_request uuid) returns text[]
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare r mymeal.data_requests; h mymeal.households; v_profiles uuid[]; v_kept uuid[]; v_files text[]; v_account boolean;
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then
    raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege';
  end if;
  select * into r from mymeal.data_requests where id = p_request and kind = 'delete' and status = 'requested' for update;
  if not found then raise exception 'no delete request waiting with that id' using errcode = 'no_data_found'; end if;
  if r.run_after is null or r.run_after > mymeal.india_today() then
    raise exception 'choose a request that is due: this one is not yet' using errcode = 'check_violation';
  end if;
  select * into h from mymeal.households where id = r.household_id for update;
  if exists (select 1 from mymeal.payments y join mymeal.subscriptions s on s.id = y.subscription_id where s.household_id = h.id and y.status = 'pending') then
    raise exception 'choose a home with no unpaid payment: one is still pending' using errcode = 'check_violation';
  end if;

  perform set_config('mymeal.erasing', 'on', true);
  v_profiles := array(select id from mymeal.health_profiles where household_id = h.id);
  v_kept := array(select m.id from mymeal.meals m join mymeal.meal_plans q on q.id = m.plan_id
                  where q.household_id = h.id and exists (select 1 from mymeal.meal_status_events e where e.meal_id = m.id and e.status = 'served'));
  v_files := array(select f.path from mymeal.cook_files f join mymeal.meals m on m.id = f.meal_id join mymeal.meal_plans q on q.id = m.plan_id where q.household_id = h.id);

  perform mymeal.notify_cook(h.id, 'Visits to home ' || mymeal.household_code(h.id) || ' have ended');
  update mymeal.assignments set status = 'cancelled', plan_id = case when plan_id in (select plan_id from mymeal.meals where id = any(v_kept)) then plan_id end,
      visit_times = null, decline_reason = null
    where household_id = h.id;

  delete from mymeal.cook_files where path = any(v_files);
  delete from mymeal.validation_log where plan_id in (select id from mymeal.meal_plans where household_id = h.id);
  delete from mymeal.meal_swaps where household_id = h.id;
  delete from mymeal.meal_ratings where household_id = h.id;
  delete from mymeal.leftover_entries where household_id = h.id;
  update mymeal.visit_logs set log = '{}', unchecked = '{}' where household_id = h.id;
  delete from mymeal.meal_status_events where meal_id in (select m.id from mymeal.meals m join mymeal.meal_plans q on q.id = m.plan_id
    where q.household_id = h.id and not m.id = any(v_kept));
  delete from mymeal.meals where plan_id in (select id from mymeal.meal_plans where household_id = h.id) and not id = any(v_kept);
  delete from mymeal.grocery_lists where household_id = h.id;
  delete from mymeal.health_profiles where household_id = h.id;   -- allergies, preferences, targets, eating records go with it
  update mymeal.meals set recipe_id = null where id = any(v_kept);
  delete from mymeal.meal_plans where household_id = h.id and not id in (select plan_id from mymeal.meals where id = any(v_kept));
  delete from mymeal.plan_ai_notes where plan_id in (select id from mymeal.meal_plans where household_id = h.id);
  delete from mymeal.dietitian_reviews where plan_id in (select id from mymeal.meal_plans where household_id = h.id);
  update mymeal.meal_plans set reasons = '{}', defaults = '{}', skipped_members = '[]', fasting = '[]', held_from = null, medical_flag = false
    where household_id = h.id;

  delete from mymeal.household_addresses where household_id = h.id;
  delete from mymeal.household_preferences where household_id = h.id;
  delete from mymeal.family_links where household_id = h.id;
  delete from mymeal.stock_levels where household_id = h.id;
  delete from mymeal.whatsapp_messages where household_id = h.id;
  delete from mymeal.service_pauses where household_id = h.id;
  delete from mymeal.change_requests where household_id = h.id;
  delete from mymeal.model_call_counts where household_id = h.id;
  delete from mymeal.model_usage where household_id = h.id;
  delete from mymeal.ai_consents where household_id = h.id;

  update mymeal.complaints set detail = null, notes = '{}', meal_label = null where household_id = h.id;
  update mymeal.cook_reports set detail = 'Erased', close_note = null where household_id = h.id;
  update mymeal.subscriptions set payment_label = null where household_id = h.id;
  update mymeal.audit_log set reason = null, details = null where subject_household_id = h.id or subject_profile_id = any(v_profiles);
  update mymeal.households set name = 'Erased', flat = null, area = null, whatsapp = null, erased_at = now() where id = h.id;

  -- the sign-in goes only for a plain customer with no other home; staff and cooks keep theirs
  v_account := exists (select 1 from mymeal.users where id = h.owner_id and role = 'customer')
    and not exists (select 1 from mymeal.households where owner_id = h.owner_id and id <> h.id and erased_at is null);
  if v_account then
    delete from mymeal.notifications where user_id = h.owner_id;
    update mymeal.users set full_name = null, phone = null, active = false where id = h.owner_id;
    delete from auth.identities where user_id = h.owner_id;
    delete from auth.sessions where user_id = h.owner_id;
    update auth.users set email = null, phone = null, encrypted_password = null, raw_user_meta_data = '{}',
      email_change = '', phone_change = '', banned_until = 'infinity' where id = h.owner_id;
  end if;
  perform set_config('mymeal.erasing', 'off', true);

  update mymeal.data_requests set status = 'done', closed_at = now(), files_to_remove = v_files where id = r.id;
  update mymeal.data_requests set status = 'cancelled', closed_at = now() where household_id = h.id and status = 'requested';
  insert into mymeal.audit_log (actor_id, actor_role, subject_household_id, action, details)
  values (auth.uid(), 'super_admin', h.id, 'home_erased', jsonb_build_object(
    'erased', jsonb_build_array('members', 'health', 'plans', 'meals', 'address', 'messages', 'typed text'),
    'members', cardinality(v_profiles), 'visitsKept', cardinality(v_kept), 'photos', cardinality(v_files), 'signInRemoved', v_account));
  return v_files;
end;
$$;

create function mymeal.admin_files_removed(p_request uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then
    raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.data_requests set files_to_remove = '{}' where id = p_request and status = 'done';
end;
$$;

-- a super admin may remove only the stored files an erase has listed
create function mymeal.file_is_to_be_removed(p_path text) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(mymeal.is_admin(array['super_admin']), false)
     and exists (select 1 from mymeal.data_requests where p_path = any(files_to_remove))
$$;
create policy cook_files_erase on storage.objects for delete to authenticated
  using (bucket_id = 'cook-files' and (select mymeal.is_active()) and mymeal.file_is_to_be_removed(name));

revoke all on function mymeal.paid_until(uuid), mymeal.delete_asked(uuid), mymeal.delete_request_meals(), mymeal.no_plan_while_deleting(),
  mymeal.export_my_data(uuid), mymeal.admin_data_requests(), mymeal.admin_erase_home(uuid), mymeal.admin_files_removed(uuid),
  mymeal.file_is_to_be_removed(text) from public, anon, authenticated;
grant execute on function mymeal.export_my_data(uuid), mymeal.admin_data_requests(), mymeal.admin_erase_home(uuid),
  mymeal.admin_files_removed(uuid), mymeal.file_is_to_be_removed(text) to authenticated;

-- Spec 007 part C (AC-ADM-37, 38): an admin deletes a home. The service stops, live assignments end, and future meals that have not
-- been cooked are skipped. Nothing is erased: erase waits for the privacy spec. The audit row holds the reason, never health details.
-- Consent needs no change here: consent_insert already allows only a member of the household, so an admin cannot record it.

create function mymeal.delete_home(p_household uuid, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text;
begin
  if not mymeal.can('view_customers') then
    raise exception 'not allowed to delete a home' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  if not exists (select 1 from mymeal.households where id = p_household) then
    raise exception 'no such home' using errcode = 'no_data_found';
  end if;

  update mymeal.subscriptions set status = 'cancelled'
    where household_id = p_household and status in ('pending_payment', 'active', 'paused');
  update mymeal.assignments set status = 'cancelled'
    where household_id = p_household and status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused');
  update mymeal.meals m set status = 'skipped', skip_reason = 'skipped'
    from mymeal.meal_plans p
    where m.plan_id = p.id and p.household_id = p_household
      and m.slot_date >= mymeal.india_today() and m.status in ('scheduled', 'cook_accepted');

  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', p_household, 'delete_home', v_reason);
end;
$$;

revoke execute on function mymeal.delete_home(uuid, text) from public, anon;
grant execute on function mymeal.delete_home(uuid, text) to authenticated, service_role;

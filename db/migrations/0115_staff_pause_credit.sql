-- MYAI-012: a pause made by staff recorded no first day, so resuming gave no credit for the days not cooked.

CREATE OR REPLACE FUNCTION mymeal.set_service(p_household uuid, p_to text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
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
  update mymeal.subscriptions set status = p_to, paused_from = case when p_to = 'paused' then mymeal.first_open_day() else paused_from end where id = v_sub.id;
  if p_to = 'paused' then
    update mymeal.assignments set status = 'paused' where household_id = p_household and status = 'active';
  else
    update mymeal.assignments set status = 'cancelled' where household_id = p_household and status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused');
  end if;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', p_household, case when p_to = 'paused' then 'pause_service' else 'cancel_service' end, v_reason);
end;
$function$;

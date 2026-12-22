-- 013 AC-ACC-10: an approved change request marks the home for a new cook; the old cook stays until the admin replaces them.
create or replace function mymeal.decide_change_request(p_request uuid, p_approve boolean, p_reason text)
 returns void language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
declare q mymeal.change_requests; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to decide change requests' using errcode = 'insufficient_privilege'; end if;
  if p_approve is null then raise exception 'choose approve or decline' using errcode = 'invalid_parameter_value'; end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.change_requests set status = case when p_approve then 'approved' else 'declined' end,
      decided_by = auth.uid(), decided_at = now(), decision_reason = v_reason
    where id = p_request and status = 'open' returning * into q;
  if not found then raise exception 'no open request with that id' using errcode = 'no_data_found'; end if;
  if p_approve then
    update mymeal.assignments set needs_replacement = true
      where household_id = q.household_id and cook_id is not null and status in ('requested', 'accepted', 'active')
        and coalesce(end_date, 'infinity') >= mymeal.india_today();
  end if;
  insert into mymeal.notifications (user_id, message)
  values (q.requested_by, 'Your request for a different cook was ' || q.status || ': ' || v_reason
          || case when p_approve then '. We are finding you a new cook.' else '' end);
  perform mymeal.audit_auth('decide_change_request', null, jsonb_build_object('request', q.id, 'status', q.status));
end;
$$;

-- reinstating a cook must not undo a change the customer was granted
create or replace function mymeal.reinstate_cook(p_cook uuid, p_reason text)
 returns void language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_profiles set suspended = false where user_id = p_cook;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  update mymeal.assignments a set needs_replacement = false where a.cook_id = p_cook
    and not exists (select 1 from mymeal.change_requests q
                    where q.household_id = a.household_id and q.status = 'approved' and q.decided_at >= a.created_at);
  perform mymeal.audit_auth('reinstate_cook', p_cook, jsonb_build_object('reason', v_reason));
end;
$$;

-- 008 AC-COOK-06: approving an application is what makes the cook account, and only the server does it.
create or replace function mymeal.review_cook(p_cook uuid, p_to text, p_reason text default null, p_background boolean default false)
 returns void language plpgsql security definer set search_path to 'mymeal', 'pg_temp' as $$
declare v_from text; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('review_cooks') then
    raise exception 'not allowed to review cooks' using errcode = 'insufficient_privilege';
  end if;
  select verification_status into v_from from mymeal.cook_profiles where user_id = p_cook for update;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  if p_to not in ('submitted', 'documents_checked', 'background_check', 'approved', 'rejected') then
    raise exception 'that status does not exist' using errcode = 'invalid_parameter_value';
  end if;
  if (p_to = 'rejected' or v_from = 'rejected') and v_reason = '' then
    raise exception 'give a reason' using errcode = 'invalid_parameter_value';
  end if;
  if p_to = 'background_check' and not coalesce(p_background, false) then
    raise exception 'record the background check result first' using errcode = 'check_violation';
  end if;
  -- one account is either a customer or a cook: turning a home's owner into a cook would lock them out of their home
  if p_to = 'approved' and exists (select 1 from mymeal.users u join mymeal.households h on h.owner_id = u.id
                                   where u.id = p_cook and u.role = 'customer') then
    raise exception 'this number has a customer account with a home. ask them to apply with another number' using errcode = 'check_violation';
  end if;
  update mymeal.cook_profiles
    set verification_status = p_to, background_recorded = background_recorded or (p_to = 'background_check')
    where user_id = p_cook;
  insert into mymeal.cook_reviews (cook_id, from_status, to_status, reason, decided_by)
  values (p_cook, v_from, p_to, nullif(v_reason, ''), auth.uid());
  perform mymeal.audit_auth('cook_review', p_cook, jsonb_build_object('from', v_from, 'to', p_to, 'reason', nullif(v_reason, '')));
  if p_to = 'approved' then
    update mymeal.users set role = 'cook' where id = p_cook and role = 'customer';
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was approved. Sign in again to see your work.');
  end if;
  if p_to = 'rejected' then
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was not approved. ' || v_reason);
  end if;
end;
$$;

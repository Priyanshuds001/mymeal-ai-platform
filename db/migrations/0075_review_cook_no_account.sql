-- Puts review_cook back as it was before 0074. Approving an application must not make the account: that is
-- promote_cook_applicant, which only a super admin may run and which sets the cook's PIN.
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
  update mymeal.cook_profiles
    set verification_status = p_to, background_recorded = background_recorded or (p_to = 'background_check')
    where user_id = p_cook;
  insert into mymeal.cook_reviews (cook_id, from_status, to_status, reason, decided_by)
  values (p_cook, v_from, p_to, nullif(v_reason, ''), auth.uid());
  perform mymeal.audit_auth('cook_review', p_cook, jsonb_build_object('from', v_from, 'to', p_to, 'reason', nullif(v_reason, '')));
  if p_to = 'rejected' then
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was not approved. ' || v_reason);
  end if;
end;
$$;

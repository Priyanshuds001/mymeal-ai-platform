-- MYAI-002: access followed active, suspended and removed, but not the approval itself, so a cook rejected after approval kept every
-- home, address and visit. Approval is now part of both checks, and their homes are told and marked for a new cook, as when suspending.

CREATE OR REPLACE FUNCTION mymeal.cook_guard()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
begin
  if not exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = auth.uid() and u.role = 'cook' and u.active and cp.verification_status = 'approved' and not cp.suspended and cp.removed_at is null) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.cook_on_duty(p_cook uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
  select exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = p_cook and u.active and cp.verification_status = 'approved' and not cp.suspended and cp.removed_at is null)
$function$;

-- What follows when a cook can no longer work: every home is told and marked for a new cook.
create function mymeal.cook_stops_work(p_cook uuid) returns void
language sql security definer set search_path to 'mymeal', 'pg_temp' as $$
  select mymeal.tell_cook_homes(p_cook, null, 'Your cook is not available any more. We are arranging another one.');
  update mymeal.assignments set needs_replacement = true
    where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') >= mymeal.india_today();
$$;
revoke all on function mymeal.cook_stops_work(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION mymeal.review_cook(p_cook uuid, p_to text, p_reason text DEFAULT NULL::text, p_background boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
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
  if v_from = 'approved' and p_to <> 'approved' then perform mymeal.cook_stops_work(p_cook); end if;
  if p_to = 'rejected' then
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was not approved. ' || v_reason);
  end if;
end;
$function$;

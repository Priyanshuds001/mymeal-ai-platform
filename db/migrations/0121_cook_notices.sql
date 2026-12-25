-- MYAI-029: an approved cook was never told. MYAI-030: a home got the same "will be cooking for you" message once per daily visit.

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
  if p_to = 'approved' then
    perform mymeal.tell(p_cook, 'Your application is approved. Our team will set up your cook account next.');
  end if;
  if p_to = 'rejected' then
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was not approved. ' || v_reason);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.respond_assignment(p_assignment uuid, p_accept boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare a mymeal.assignments%rowtype; v_reason text := btrim(coalesce(p_reason, '')); v_name text; v_owner uuid;
begin
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found or a.cook_id is distinct from auth.uid() or a.status <> 'requested' or not mymeal.cook_on_duty(auth.uid()) then
    raise exception 'there is no request for you to answer' using errcode = 'insufficient_privilege';
  end if;
  if p_accept then
    perform mymeal.lock_cook_bookings(a.cook_id);
    if exists (select 1 from mymeal.assignments o
               where o.cook_id = a.cook_id and o.id <> a.id and o.status in ('accepted', 'active', 'paused')
                 and o.start_date <= coalesce(a.end_date, 'infinity') and a.start_date <= coalesce(o.end_date, 'infinity')
                 and o.visit_start < a.visit_end and a.visit_start < o.visit_end
                 and not exists (select 1 from mymeal.audit_log l
                                 where l.action = 'assign_cook' and l.subject_user_id = a.cook_id and l.details ->> 'assignment' in (a.id::text, o.id::text)
                                   and l.details -> 'clashes' ? 'cook_busy' and l.details ->> 'override_reason' is not null)) then
      raise exception 'you already cook for another home at that time, so decline this one or ask our team' using errcode = 'check_violation';
    end if;
    update mymeal.assignments set status = 'accepted' where id = a.id;
    select full_name into v_name from mymeal.users where id = a.cook_id;
    select owner_id into v_owner from mymeal.households where id = a.household_id;
    perform mymeal.tell(v_owner, coalesce(v_name, 'Your cook') || ' will be cooking for you.');   -- once, however many visits a day
    perform mymeal.audit_auth('assignment_accepted', a.cook_id, jsonb_build_object('assignment', a.id));
  else
    if v_reason = '' then raise exception 'give a reason for declining' using errcode = 'invalid_parameter_value'; end if;
    update mymeal.assignments set status = 'needs_assignment', cook_id = null, decline_reason = v_reason, declined_by = a.cook_id where id = a.id;
    perform mymeal.audit_auth('assignment_declined', a.cook_id, jsonb_build_object('assignment', a.id, 'reason', v_reason));
  end if;
end;
$function$;

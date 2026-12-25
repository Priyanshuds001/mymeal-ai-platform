-- MYAI-007: a suspended cook kept the days they covered for others, so nobody was shown those meals.
-- MYAI-008: turning a cook off did not tell their homes or mark them for a new cook, as suspending does. Both now share one step.

create or replace function mymeal.cook_stops_work(p_cook uuid) returns void
language sql security definer set search_path to 'mymeal', 'pg_temp' as $$
  select mymeal.tell_cook_homes(p_cook, null, 'Your cook is not available any more. We are arranging another one.');
  update mymeal.assignments set needs_replacement = true
    where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') >= mymeal.india_today();
  -- cover days go back to the home's own cook; past days stay as the record of who came
  delete from mymeal.assignment_overrides where cook_id = p_cook and day >= mymeal.india_today();
$$;

CREATE OR REPLACE FUNCTION mymeal.suspend_cook(p_cook uuid, p_reason text, p_complaint uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_profiles set suspended = true where user_id = p_cook;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  perform mymeal.cook_stops_work(p_cook);
  perform mymeal.audit_auth('suspend_cook', p_cook, jsonb_build_object('reason', v_reason, 'complaint', p_complaint));
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.set_cook_active(p_cook uuid, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.users set active = p_active where id = p_cook and role = 'cook';
  if not found then raise exception 'that person is not a cook' using errcode = 'invalid_parameter_value'; end if;
  if not p_active then
    perform mymeal.end_sessions(p_cook);
    perform mymeal.cook_stops_work(p_cook);
  end if;
  perform mymeal.audit_auth(case when p_active then 'cook_turned_on' else 'cook_turned_off' end, p_cook, '{}'::jsonb);
end;
$function$;

-- complaints' insert trigger sets in_safety_log to false, so a cook's safety report sets it after inserting.
create or replace function mymeal.raise_cook_report(p_topic text, p_detail text, p_household uuid default null) returns bigint
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_detail text := btrim(coalesce(p_detail, '')); v_complaint uuid; v_no bigint;
begin
  perform mymeal.cook_guard();
  if p_topic is null or p_topic not in ('household', 'pay', 'safety', 'app') or char_length(v_detail) not between 1 and 500 then
    raise exception 'say what happened, in up to 500 letters' using errcode = 'invalid_parameter_value';
  end if;
  if p_household is not null and not exists (select 1 from mymeal.assignments where cook_id = auth.uid() and household_id = p_household
       and status in ('accepted', 'active') and coalesce(end_date, 'infinity') >= mymeal.india_today()) then
    raise exception 'that home is not yours' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from mymeal.cook_reports where cook_id = auth.uid() and created_at > now() - interval '1 day'
        and (topic = 'safety') = (p_topic = 'safety')) >= (case when p_topic = 'safety' then 20 else 5 end) then
    raise exception 'you have sent many reports today. Call the admin team' using errcode = 'check_violation';
  end if;
  if p_household is not null and p_topic in ('household', 'safety') then
    insert into mymeal.complaints (household_id, cook_id, type, detail, opened_by)
    values (p_household, auth.uid(), case when p_topic = 'safety' then 'allergy_safety' else 'other' end, v_detail, auth.uid())
    returning id into v_complaint;
    -- the insert trigger clears in_safety_log, so it is set afterwards
    if p_topic = 'safety' then update mymeal.complaints set in_safety_log = true where id = v_complaint; end if;
  end if;
  insert into mymeal.cook_reports (cook_id, household_id, complaint_id, topic, detail)
  values (auth.uid(), p_household, v_complaint, p_topic, v_detail) returning report_no into v_no;
  return v_no;
end;
$$;

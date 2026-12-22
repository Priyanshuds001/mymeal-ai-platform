-- Spec 004 AC-ONB-17: the goal guard also checks a person who gave an age instead of a date of birth.
-- check_goal_for_age() (0009) returned early when birth_date was null; age_years (0017) was never checked. The date of birth wins over
-- age_years, as ageOf in lib/onboarding/member.ts does. Still only on change; existing rows are not re-checked.
-- Never edit this file after it is applied; add a new migration instead.

create or replace function mymeal.check_goal_for_age() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_age integer;
begin
  if tg_op = 'UPDATE' and (new.goal, new.birth_date, case when new.birth_date is null then new.age_years end)
     is not distinct from (old.goal, old.birth_date, case when old.birth_date is null then old.age_years end) then
    return new;
  end if;
  if new.birth_date > v_today or new.birth_date < date '1900-01-01' then
    raise exception 'date of birth is not valid' using errcode = 'check_violation';
  end if;
  v_age := case when new.birth_date is null then new.age_years else extract(year from age(v_today, new.birth_date)) end;
  if v_age < 18 and new.goal <> 'healthy_growth' then
    raise exception 'people under 18 can only have the healthy growth goal' using errcode = 'check_violation';
  elsif v_age >= 18 and new.goal = 'healthy_growth' then
    raise exception 'healthy growth is only for people under 18' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

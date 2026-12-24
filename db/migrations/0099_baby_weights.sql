-- Spec 004 AC-ONB-37: a child under 2 may weigh less than 10 kg (from 2 kg). Everyone else keeps the 10 kg minimum, and so does a person
-- whose age is not known. A check constraint cannot read today's date, so the part that depends on age is a trigger.
-- Only on change: a child who turns 2 is not blocked from other edits. Tested by db/tests/baby_weight.test.sql.
-- Never edit this file after it is applied; add a new migration instead.

create function mymeal.check_weight_for_age() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_age integer;
begin
  if new.weight_kg is null or new.weight_kg >= 10 then return new; end if;
  if tg_op = 'UPDATE' and (new.weight_kg, new.birth_date, case when new.birth_date is null then new.age_years end)
     is not distinct from (old.weight_kg, old.birth_date, case when old.birth_date is null then old.age_years end) then
    return new;
  end if;
  v_age := case when new.birth_date is null then new.age_years else extract(year from age(v_today, new.birth_date)) end;
  if v_age is null or v_age >= 2 then
    raise exception 'a weight under 10 kg is only for a child under 2' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function mymeal.check_weight_for_age() from public, anon, authenticated;

create trigger health_profiles_weight_age before insert or update on mymeal.health_profiles
  for each row execute function mymeal.check_weight_for_age();

alter table mymeal.health_profiles
  drop constraint health_profiles_weight_range,
  add constraint health_profiles_weight_range check (weight_kg between 2 and 300) not valid;

-- A cook's meal photo is kept only when the home has turned on "Keep my meal photos" (off by default, spec 013 privacy).
-- Tested by db/tests/cook_files.test.sql.

create function mymeal.meal_photo_allowed(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((select c.is_on from mymeal.meals m
      join mymeal.meal_plans p on p.id = m.plan_id
      join mymeal.privacy_choices c on c.household_id = p.household_id and c.choice = 'meal_photos'
    where m.id = p_meal order by c.seq desc limit 1), false)
$$;
revoke all on function mymeal.meal_photo_allowed(uuid) from public, anon;
grant execute on function mymeal.meal_photo_allowed(uuid) to authenticated, service_role;

do $$
declare d text := pg_get_functiondef('mymeal.add_cook_file(text, text, uuid)'::regprocedure);
  n text;
begin
  n := replace(d, 'insert into mymeal.cook_files', 'if p_meal is not null and not mymeal.meal_photo_allowed(p_meal) then
    raise exception ''this home has not allowed meal photos'' using errcode = ''insufficient_privilege'';
  end if;
  insert into mymeal.cook_files');
  if n = d then raise exception 'add_cook_file was not changed'; end if;
  execute n;
end $$;

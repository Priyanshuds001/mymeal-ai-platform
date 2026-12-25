-- MYAI-015: two sign-ups at the same moment both found no home and each made one. The second now waits for the first.

CREATE OR REPLACE FUNCTION mymeal.start_household(p_name text DEFAULT 'My home'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_household uuid;
  v_holder uuid;
begin
  if v_uid is null or not exists (select 1 from mymeal.users where id = v_uid and role = 'customer' and active) then
    raise exception 'only a customer can start a household' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from mymeal.users where id = v_uid for update;
  select id into v_household from mymeal.households where owner_id = v_uid order by created_at limit 1;
  if v_household is null then
    insert into mymeal.households (owner_id, name) values (v_uid, coalesce(nullif(btrim(p_name), ''), 'My home')) returning id into v_household;
  end if;
  select id into v_holder from mymeal.health_profiles where household_id = v_household and is_account_holder limit 1;
  if v_holder is null then
    insert into mymeal.health_profiles (household_id, name, relation, is_account_holder)
    values (v_household, coalesce(nullif(btrim((select full_name from mymeal.users where id = v_uid)), ''), 'Me'), 'self', true)
    returning id into v_holder;
  end if;
  return jsonb_build_object('household_id', v_household, 'holder_id', v_holder);
end;
$function$;

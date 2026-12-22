-- AC-SF-01: a locked, reset-pending or switched-off name answered differently to the right PIN, so the lock could be used to
-- find it. Those states now answer "wrong" whatever was typed. Attempts in them are still not counted (AC-AUTH-05).
create or replace function mymeal.verify_cook_pin(p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare
  c mymeal.cook_credentials;
  v_match boolean;
  v_active boolean;
  v_lockouts timestamptz[];
  v_wrong constant jsonb := jsonb_build_object('ok', false, 'reason', 'wrong');
begin
  if p_name is null or p_pin is null then
    perform crypt('0000', gen_salt('bf', 10));
    return v_wrong;
  end if;
  select * into c from mymeal.cook_credentials
    where sign_in_key = lower(normalize(btrim(p_name), nfkc)) for update;
  if not found then
    perform crypt(p_pin, gen_salt('bf', 10));
    return v_wrong;
  end if;
  v_match := crypt(p_pin, c.pin_hash) = c.pin_hash;
  select active into v_active from mymeal.users where id = c.user_id;

  if (c.locked_until is not null and c.locked_until > now()) or c.admin_reset_required or not v_active then
    return v_wrong;
  end if;
  if v_match then
    update mymeal.cook_credentials set failed_count = 0, locked_until = null, updated_at = now() where user_id = c.user_id;
    return jsonb_build_object('ok', true, 'user_id', c.user_id);
  end if;

  if c.failed_count + 1 >= 5 then
    v_lockouts := array(select t from unnest(c.lockouts) t where t > now() - interval '24 hours') || now();
    update mymeal.cook_credentials set failed_count = 0, locked_until = now() + interval '15 minutes',
      lockouts = v_lockouts, admin_reset_required = coalesce(array_length(v_lockouts, 1), 0) >= 3, updated_at = now()
      where user_id = c.user_id;
    if coalesce(array_length(v_lockouts, 1), 0) >= 3 then
      perform mymeal.audit_auth('cook_pin_admin_reset_required', c.user_id, jsonb_build_object('sign_in_name', c.sign_in_name));
    end if;
  else
    update mymeal.cook_credentials set failed_count = failed_count + 1, updated_at = now() where user_id = c.user_id;
  end if;
  return v_wrong;
end;
$$;

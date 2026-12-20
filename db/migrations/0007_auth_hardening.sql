-- Spec 003 / 0007: fixes from the ECC database and healthcare reviews of 0006. Tested by db/tests/auth.test.sql.

-- a sign-up must never be blocked by our own bookkeeping: fall back to a plain customer row and warn
create or replace function mymeal.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_invite mymeal.staff_invites;
  v_role text := 'customer';
  v_admin text := null;
begin
  begin
    if new.raw_app_meta_data ->> 'role' = 'cook' then
      v_role := 'cook';
    elsif new.email is not null and new.email_confirmed_at is not null then
      select * into v_invite from mymeal.staff_invites
        where email = lower(btrim(new.email)) and used_at is null and expires_at > now() for update;
      if found then
        v_role := 'admin';
        v_admin := v_invite.admin_role;
        update mymeal.staff_invites set used_at = now() where id = v_invite.id;
      end if;
    end if;
    insert into mymeal.users (id, role, admin_role, full_name, phone)
    values (new.id, v_role, v_admin, nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(new.phone, ''));
  exception when others then
    raise warning 'handle_new_auth_user fell back to a customer row for %: %', new.id, sqlerrm;
    insert into mymeal.users (id, role) values (new.id, 'customer') on conflict (id) do nothing;
  end;
  return new;
end;
$$;

create or replace function mymeal.handle_auth_user_update() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_invite mymeal.staff_invites;
begin
  begin
    if new.phone is distinct from old.phone then
      update mymeal.users set phone = nullif(new.phone, '') where id = new.id;
    end if;
    if new.email is not null and new.email_confirmed_at is not null and old.email_confirmed_at is null then
      select * into v_invite from mymeal.staff_invites
        where email = lower(btrim(new.email)) and used_at is null and expires_at > now() for update;
      if found and exists (select 1 from mymeal.users where id = new.id and role = 'customer') then
        update mymeal.staff_invites set used_at = now() where id = v_invite.id;
        update mymeal.users set role = 'admin', admin_role = v_invite.admin_role where id = new.id;
      end if;
    end if;
  exception when others then
    raise warning 'handle_auth_user_update failed for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

-- refresh_tokens.user_id is varchar: compare as text so its index is used
create or replace function mymeal.end_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
end;
$$;

-- two simultaneous demotions queue on one lock instead of deadlocking
create or replace function mymeal.keep_one_super_admin() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_others integer;
begin
  if old.role = 'admin' and old.admin_role = 'super_admin' and old.active
     and (tg_op = 'DELETE'
          or not (new.role = 'admin' and new.admin_role = 'super_admin' and new.active)) then
    perform pg_advisory_xact_lock(hashtext('mymeal.super_admin'));
    select count(*) into v_others from mymeal.users
      where role = 'admin' and admin_role = 'super_admin' and active and id <> old.id;
    if v_others = 0 then
      raise exception 'the last active super admin cannot be removed, switched off or demoted'
        using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- the active check runs once per query, not once per row
create or replace function mymeal.my_households() returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select id from mymeal.households where owner_id = auth.uid() and (select mymeal.is_active())
$$;

create or replace function mymeal.cook_households(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select household_id from mymeal.assignments
  where cook_id = auth.uid() and status = any (statuses) and (select mymeal.is_active())
$$;

create or replace function mymeal.cook_profile_ids(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select hp.id from mymeal.health_profiles hp
  join mymeal.assignments a on a.household_id = hp.household_id
  where a.cook_id = auth.uid() and a.status = any (statuses) and (select mymeal.is_active())
$$;

-- old throttle rows are removed now and then, whatever key they belong to
create or replace function mymeal.throttle_hit(p_key text, p_max integer, p_window_sec integer) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_count integer; v_oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from mymeal.auth_throttle where key = p_key and at <= now() - make_interval(secs => p_window_sec);
  if random() < 0.02 then
    delete from mymeal.auth_throttle where at <= now() - interval '2 days';
  end if;
  select count(*), min(at) into v_count, v_oldest from mymeal.auth_throttle where key = p_key;
  if v_count >= p_max then
    return jsonb_build_object('allowed', false,
      'retry_after_sec', greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_sec) - now())))::integer));
  end if;
  insert into mymeal.auth_throttle (key) values (p_key);
  return jsonb_build_object('allowed', true, 'retry_after_sec', 0);
end;
$$;

alter table mymeal.staff_invites drop constraint staff_invites_invited_by_fkey;
alter table mymeal.staff_invites add constraint staff_invites_invited_by_fkey
  foreign key (invited_by) references mymeal.users (id) on delete set null;

-- a locked name says "locked" only to someone who holds the right PIN; everyone else sees "wrong",
-- so locking cannot be used to find out which names exist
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

  if c.locked_until is not null and c.locked_until > now() then
    return case when v_match then jsonb_build_object('ok', false, 'reason', 'locked') else v_wrong end;
  end if;
  if c.admin_reset_required then
    return case when v_match then jsonb_build_object('ok', false, 'reason', 'admin_reset') else v_wrong end;
  end if;
  if not v_active then
    return case when v_match then jsonb_build_object('ok', false, 'reason', 'inactive') else v_wrong end;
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

-- a taken sign-in name gets a plain message (same error code)
create or replace function mymeal.set_cook_pin(p_user uuid, p_name text, p_pin text) returns void
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if not (mymeal.is_service() or mymeal.can('manage_cooks')) then
    raise exception 'not allowed to set a cook PIN' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.users where id = p_user and role = 'cook') then
    raise exception 'that person is not a cook' using errcode = 'invalid_parameter_value';
  end if;
  if v_name = '' or length(v_name) > 40 then
    raise exception 'the sign-in name must be 1 to 40 characters' using errcode = 'invalid_parameter_value';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'the PIN must be exactly 4 digits' using errcode = 'invalid_parameter_value';
  end if;
  if p_pin ~ '^([0-9])\1{3}$'
     or p_pin in ('0123', '1234', '2345', '3456', '4567', '5678', '6789', '3210', '4321', '5432', '6543', '7654', '8765', '9876') then
    raise exception 'that PIN is too easy to guess' using errcode = 'invalid_parameter_value';
  end if;
  begin
    insert into mymeal.cook_credentials (user_id, sign_in_name, sign_in_key, pin_hash)
    values (p_user, v_name, lower(normalize(v_name, nfkc)), crypt(p_pin, gen_salt('bf', 10)))
    on conflict (user_id) do update set
      sign_in_name = excluded.sign_in_name, sign_in_key = excluded.sign_in_key, pin_hash = excluded.pin_hash,
      failed_count = 0, locked_until = null, lockouts = '{}', admin_reset_required = false, updated_at = now();
  exception when unique_violation then
    raise exception 'that sign-in name is already taken' using errcode = 'unique_violation';
  end;
  perform mymeal.end_sessions(p_user);
  perform mymeal.audit_auth('cook_pin_set', p_user, jsonb_build_object('sign_in_name', v_name));
end;
$$;

-- switching someone off also bans them at Supabase sign-in, and the server (service role) may do it too (AC-AUTH-20, 27)
create or replace function mymeal.set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_role text;
begin
  select role into v_role from mymeal.users where id = p_user;
  if not found then
    raise exception 'no such person' using errcode = 'invalid_parameter_value';
  end if;
  if not (mymeal.is_service()
          or mymeal.can(case when v_role in ('admin', 'dietitian') then 'manage_team' else 'manage_cooks' end)) then
    raise exception 'not allowed to switch this person on or off' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.users set active = p_active where id = p_user;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_user;
  if not p_active then perform mymeal.end_sessions(p_user); end if;
  perform mymeal.audit_auth(case when p_active then 'user_reactivated' else 'user_deactivated' end, p_user, null);
end;
$$;

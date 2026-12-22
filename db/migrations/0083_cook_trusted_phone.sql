-- Spec 027 AC-SF2-07. Anyone who knows a cook's sign-in name can guess until the name locks, and three locks need an admin reset.
-- The limits for an unknown phone stay as they are (they are what protects a 4-digit PIN). A phone the cook has signed in on holds
-- a random key, and with it the name's lock does not apply: that phone has its own five tries.
create table mymeal.cook_phones (
  token_hash text primary key,
  user_id uuid not null references mymeal.users (id) on delete cascade,
  failed_count integer not null default 0,
  used_at timestamptz not null default now()
);
alter table mymeal.cook_phones enable row level security;
create policy active_only on mymeal.cook_phones as restrictive for all to authenticated using ((select mymeal.is_active()));
revoke all on mymeal.cook_phones from public, anon, authenticated;
grant all on mymeal.cook_phones to service_role;

-- only the hash is kept; the newest five phones of a cook are remembered
create function mymeal.remember_cook_phone(p_user uuid) returns text
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare v_key text := encode(gen_random_bytes(32), 'hex');
begin
  insert into mymeal.cook_phones (token_hash, user_id) values (encode(digest(v_key, 'sha256'), 'hex'), p_user);
  delete from mymeal.cook_phones where user_id = p_user
    and token_hash not in (select token_hash from mymeal.cook_phones where user_id = p_user order by used_at desc, token_hash limit 5);
  return v_key;
end;
$$;

create function mymeal.verify_cook_sign_in(p_name text, p_pin text, p_phone text) returns jsonb
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare
  c mymeal.cook_credentials;
  d mymeal.cook_phones;
begin
  if p_phone is null or p_name is null or p_pin is null then return mymeal.verify_cook_pin(p_name, p_pin); end if;
  select * into c from mymeal.cook_credentials where sign_in_key = lower(normalize(btrim(p_name), nfkc));
  select * into d from mymeal.cook_phones
    where token_hash = encode(digest(p_phone, 'sha256'), 'hex') and user_id = c.user_id for update;
  if d.token_hash is null or not exists (select 1 from mymeal.users where id = c.user_id and active) then
    return mymeal.verify_cook_pin(p_name, p_pin);
  end if;
  if crypt(p_pin, c.pin_hash) = c.pin_hash then
    update mymeal.cook_phones set failed_count = 0, used_at = now() where token_hash = d.token_hash;
    return jsonb_build_object('ok', true, 'user_id', c.user_id, 'known_phone', true);
  end if;
  if d.failed_count + 1 >= 5 then
    delete from mymeal.cook_phones where token_hash = d.token_hash;
  else
    update mymeal.cook_phones set failed_count = failed_count + 1 where token_hash = d.token_hash;
  end if;
  return jsonb_build_object('ok', false, 'reason', 'wrong');
end;
$$;

-- a new PIN (an admin reset, say after a lost phone) forgets every phone
create function mymeal.forget_cook_phones() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  delete from mymeal.cook_phones where user_id = new.user_id;
  return new;
end;
$$;
create trigger cook_credentials_new_pin after update of pin_hash on mymeal.cook_credentials
  for each row when (old.pin_hash is distinct from new.pin_hash) execute function mymeal.forget_cook_phones();

revoke all on function mymeal.remember_cook_phone(uuid), mymeal.verify_cook_sign_in(text, text, text), mymeal.forget_cook_phones()
  from public, anon, authenticated;
grant execute on function mymeal.remember_cook_phone(uuid), mymeal.verify_cook_sign_in(text, text, text) to service_role;

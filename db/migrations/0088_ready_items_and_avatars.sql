-- 1. The cook's "items ready" screen: what each of their homes has ticked as bought and sent. Names and amounts only.
create function mymeal.cook_ready_items() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'code', mymeal.household_code(h.id), 'name', h.name, 'sentAt', l.sent_to_cook_at,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'grams', i.grams) order by g.name), '[]')
                  from mymeal.grocery_items i join mymeal.ingredients g on g.id = i.ingredient_id
                 where i.list_id = l.id and i.state = 'ready')
    ) order by l.sent_to_cook_at desc), '[]')
    from mymeal.grocery_lists l join mymeal.households h on h.id = l.household_id
    where l.sent_to_cook_at > now() - interval '7 days'
      and (mymeal.cook_covers(h.id) or exists (select 1 from mymeal.assignments a
            where a.household_id = h.id and a.cook_id = auth.uid() and a.status in ('accepted', 'active'))));
end;
$$;
revoke all on function mymeal.cook_ready_items() from public, anon;
grant execute on function mymeal.cook_ready_items() to authenticated, service_role;

-- 2. Profile photos: a private bucket where each person reaches only the folder named after their own id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy avatars_own on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

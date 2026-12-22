-- AC-AUTH-27: every table with row security refuses a switched-off person, including the tables added after 0006.
do $$
declare r record;
begin
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'mymeal' and c.relkind = 'r' and c.relrowsecurity
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'active_only')
  loop
    execute format('create policy active_only on mymeal.%I as restrictive for all to authenticated using ((select mymeal.is_active()))', r.relname);
  end loop;
end $$;

-- AC-PAN-02: the newest stock check wins, also when two are saved in one transaction
alter table mymeal.stock_levels alter column checked_at set default clock_timestamp();

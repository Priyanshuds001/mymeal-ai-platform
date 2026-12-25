-- Supabase refuses an UPDATE without a WHERE in any request that comes through its API. The invoice counter had one (0024), so every correct
-- payment was refused and the plan was never switched on (AC-SUB-11, 13). The counter has one row, only_row = true.
-- Tested by db/tests/safe_update.test.sql.
create or replace function mymeal.next_invoice_number() returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  update mymeal.invoice_counter set last_number = last_number + 1 where only_row returning last_number into strict n;
  return 'INV-' || lpad(n::text, 4, '0');
end;
$$;
revoke all on function mymeal.next_invoice_number() from public, anon, authenticated;

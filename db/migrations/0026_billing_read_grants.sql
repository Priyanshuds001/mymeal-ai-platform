-- Spec 010: the customer app reads the price list and the trial length. Migration 0024 gave both tables a row-level policy for
-- customers but forgot the table grant, so every read was refused (403). Customers may read only; the policies still limit the rows
-- (active prices; the one settings row). Nothing is granted to anon, and no write is granted to anyone but the service role.
grant select on mymeal.plan_prices, mymeal.billing_settings to authenticated;

-- Spec 002 / 0005: Supabase security advisor warning "function_search_path_mutable" on the append-only trigger function.
alter function mymeal.forbid_change() set search_path = pg_catalog, pg_temp;

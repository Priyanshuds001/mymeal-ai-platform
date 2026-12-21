-- 0021 created meal_ratings with a read policy but no table grant, so a signed-in customer could not read their own rating.
-- Rows stay limited by the policy: the household owner and admins only; a cook reads none.
grant select on mymeal.meal_ratings to authenticated;

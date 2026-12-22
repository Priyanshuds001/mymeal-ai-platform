-- DEV ONLY. Undoes mock_customer_week.sql: removes the mock cook and everything the seed added, and puts the plan back where it was
-- (validated, 6 days later, not confirmed). Confirmations are append-only, so their trigger is switched off for the delete and back on.
DO $c$
DECLARE
  cook uuid := 'aaaaaaaa-0000-4000-8000-0000000000c1';
  hh uuid;  plan uuid;  own uuid;
BEGIN
  SELECT a.household_id, a.plan_id INTO hh, plan FROM mymeal.assignments a WHERE a.cook_id = cook LIMIT 1;
  IF hh IS NULL THEN RAISE EXCEPTION 'nothing to clean up (no mock assignment)'; END IF;
  SELECT owner_id INTO own FROM mymeal.households WHERE id = hh;

  ALTER TABLE mymeal.consumption_logs DISABLE TRIGGER consumption_logs_append_only;
  DELETE FROM mymeal.consumption_logs WHERE meal_id IN (SELECT id FROM mymeal.meals WHERE plan_id = plan);
  ALTER TABLE mymeal.consumption_logs ENABLE TRIGGER consumption_logs_append_only;

  DELETE FROM mymeal.meal_ratings WHERE meal_id IN (SELECT id FROM mymeal.meals WHERE plan_id = plan);
  DELETE FROM mymeal.meal_status_events WHERE meal_id IN (SELECT id FROM mymeal.meals WHERE plan_id = plan);
  DELETE FROM mymeal.grocery_swaps WHERE household_id = hh;
  DELETE FROM mymeal.grocery_lists WHERE household_id = hh;           -- items go with the list
  DELETE FROM mymeal.stock_levels WHERE household_id = hh;
  DELETE FROM mymeal.whatsapp_messages WHERE household_id = hh;

  DELETE FROM mymeal.notifications WHERE user_id = own AND message IN (
    'Lunch was served. Tell us what you ate.', 'Your plan for 24 to 30 December is ready to review.', 'Your calories were on target yesterday.',
    'Sunita Rao accepted your home and starts on Wednesday.', 'Your payment was received. Thank you.');
  DELETE FROM mymeal.complaints WHERE household_id = hh AND detail LIKE 'MOCK:%';
  DELETE FROM mymeal.change_requests WHERE household_id = hh AND reason LIKE 'MOCK:%';
  DELETE FROM mymeal.subscriptions WHERE household_id = hh AND gateway_ref = 'mock_sub';   -- payments and invoices go with it

  -- the mock second person (added through the app for the household and fast-day screens) and the fast day given to them
  DELETE FROM mymeal.health_profiles WHERE household_id = hh AND name = 'MOCK Rohan' AND NOT is_account_holder;
  UPDATE mymeal.meal_plans SET fasting = '[]'::jsonb WHERE id = plan;
  DELETE FROM mymeal.assignments WHERE cook_id = cook;
  -- the plan was paused (every meal skipped as paused) when the seed ran; restore that
  UPDATE mymeal.meals SET status = 'skipped', skip_reason = 'paused', slot_date = slot_date + 6 WHERE plan_id = plan;
  UPDATE mymeal.meal_plans SET start_date = start_date + 6, end_date = end_date + 6, status = 'validated', confirmed_at = NULL, confirmed_by = NULL WHERE id = plan;
  DELETE FROM mymeal.cook_profiles WHERE user_id = cook;
  DELETE FROM auth.users WHERE id = cook;                              -- the mymeal.users row goes with it
END
$c$;

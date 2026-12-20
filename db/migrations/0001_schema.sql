-- Spec 002 / 0001: tables, constraints and append-only triggers, all in schema "mymeal".
-- Nothing in "public" is touched (AC-DB-10).
create schema if not exists mymeal;

-- ---------- identity ----------
create table mymeal.users (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('customer', 'cook', 'dietitian', 'admin')),
  admin_role text check (admin_role in ('super_admin', 'operations', 'support', 'ai_quality')),
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  constraint admin_role_matches_role check ((role = 'admin') = (admin_role is not null))
);

create table mymeal.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references mymeal.users (id),
  name text not null,
  flat text,
  area text,
  whatsapp text,
  created_at timestamptz not null default now()
);

-- full address is split out so a cook cannot read it before accepting (AC-RLS-04)
create table mymeal.household_addresses (
  household_id uuid primary key references mymeal.households (id) on delete cascade,
  address_line text not null,
  access_notes text
);

-- ---------- health data (one row per person, including family members) ----------
create table mymeal.health_profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  name text not null,
  relation text,
  sex text check (sex in ('female', 'male')),
  birth_date date,
  height_cm numeric check (height_cm > 0),
  weight_kg numeric check (weight_kg > 0),
  target_weight_kg numeric check (target_weight_kg > 0),
  goal text check (goal in ('lose', 'maintain', 'gain', 'healthy_growth')),
  pace_kg_per_week numeric check (pace_kg_per_week >= 0),
  activity text check (activity in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  diet text check (diet in ('vegetarian', 'vegan', 'jain', 'eggetarian', 'non_vegetarian')),
  conditions text[] not null default '{}',
  unmapped_conditions text[] not null default '{}',
  medicines text[] not null default '{}',
  pregnant boolean not null default false,
  breastfeeding boolean not null default false,
  is_account_holder boolean not null default false,
  consent_at timestamptz,
  consent_version text,
  created_at timestamptz not null default now()
);

create table mymeal.allergies (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  allergen text not null check (btrim(allergen) <> ''),
  severity text not null default 'moderate' check (severity in ('mild', 'moderate', 'severe')),
  typed boolean not null default false,          -- typed by the customer, not picked from the list (SAF-12)
  confirmed boolean not null default true,       -- false until an admin maps a typed allergy to ingredients
  created_at timestamptz not null default now()
);

create table mymeal.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  kcal numeric not null check (kcal > 0),
  protein_g numeric not null check (protein_g >= 0),
  carbs_g numeric not null check (carbs_g >= 0),
  fat_g numeric not null check (fat_g >= 0),
  medical_flag boolean not null default false,
  engine_version text not null,
  prompt_version text not null,
  created_at timestamptz not null default now()
);

create table mymeal.food_preferences (
  profile_id uuid primary key references mymeal.health_profiles (id) on delete cascade,
  cuisines text[] not null default '{}',
  dislikes text[] not null default '{}',
  spice text not null default 'medium' check (spice in ('mild', 'medium', 'hot')),
  oil text not null default 'low' check (oil in ('low', 'medium', 'regular')),
  weekly_budget_inr integer check (weekly_budget_inr > 0),   -- null means no limit
  equipment text[] not null default array['gas_stove', 'pressure_cooker'],
  meal_times jsonb,
  visit_windows jsonb
);

create table mymeal.fasting_days (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  kind text not null check (kind in ('date', 'weekday', 'festival')),
  on_date date,
  weekday smallint check (weekday between 0 and 6),
  festival text,
  fasting_type text not null check (fasting_type in ('upvas_food', 'fruits_milk')),
  rock_salt boolean not null default true,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  created_at timestamptz not null default now()
);

create table mymeal.member_meals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  meal_slot text not null check (meal_slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  eats_at_home boolean not null default true,
  packed_lunch boolean not null default false,
  unique (profile_id, meal_slot)
);

-- ---------- verified reference data ----------
create table mymeal.ingredients (
  id text primary key,
  name text not null,
  kcal_per_100g numeric not null check (kcal_per_100g >= 0),
  protein_per_100g numeric not null check (protein_per_100g >= 0),
  carbs_per_100g numeric not null check (carbs_per_100g >= 0),
  fat_per_100g numeric not null check (fat_per_100g >= 0),
  fibre_per_100g numeric not null check (fibre_per_100g >= 0),
  allergens text[],                                -- null = "no declaration": never assumed safe (SAF-02)
  groups text[] not null default '{}',
  upvas_allowed boolean not null default false,
  fruit boolean not null default false,
  dataset text not null default 'sample',
  constraint allergen_tags_not_blank check (allergens is null or array_position(allergens, '') is null)
);
comment on table mymeal.ingredients is
  'Verified reference ingredients. The seeded rows are a small sample, not a licensed IFCT dataset.';

create table mymeal.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  method text,
  prep_minutes integer check (prep_minutes > 0),
  special_prep text,
  engine_version text not null,
  prompt_version text not null,
  created_at timestamptz not null default now()
);

create table mymeal.recipe_ingredients (
  recipe_id uuid not null references mymeal.recipes (id) on delete cascade,
  ingredient_id text not null references mymeal.ingredients (id),
  grams numeric not null check (grams > 0),
  primary key (recipe_id, ingredient_id)
);

-- ---------- plans and meals ----------
create table mymeal.meal_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  status text not null default 'draft' check (status in
    ('draft', 'validated', 'pending_dietitian_review', 'confirmed', 'in_progress', 'completed', 'rejected')),
  medical_flag boolean not null default false,
  engine_version text not null,
  prompt_version text not null,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table mymeal.meals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references mymeal.meal_plans (id) on delete cascade,
  recipe_id uuid references mymeal.recipes (id),
  slot_date date not null,
  slot text not null check (slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  status text not null default 'scheduled' check (status in
    ('scheduled', 'cook_accepted', 'preparing', 'prepared', 'served', 'confirmed_eaten', 'skipped', 'unconfirmed', 'partially_eaten')),
  servings numeric not null default 1 check (servings > 0),
  engine_version text not null,
  prompt_version text not null,
  created_at timestamptz not null default now()
);

create table mymeal.dietitian_reviews (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references mymeal.meal_plans (id) on delete cascade,
  reviewer_id uuid not null references mymeal.users (id),
  decision text not null check (decision in ('approved', 'rejected', 'changes_requested')),
  notes text,
  created_at timestamptz not null default clock_timestamp()   -- ordered even inside one transaction
);

-- ---------- cooks and assignments ----------
create table mymeal.cook_profiles (
  user_id uuid primary key references mymeal.users (id) on delete cascade,
  area text,
  travel_areas text[] not null default '{}',
  cuisines text[] not null default '{}',
  skills text[] not null default '{}',
  languages text[] not null default '{}',
  experience_years integer check (experience_years >= 0),
  verification_status text not null default 'submitted' check (verification_status in
    ('submitted', 'documents_checked', 'background_check', 'approved', 'rejected')),
  documents jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table mymeal.availability (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);

create table mymeal.assignments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  cook_id uuid references mymeal.users (id),
  plan_id uuid references mymeal.meal_plans (id),
  status text not null default 'needs_assignment' check (status in
    ('needs_assignment', 'requested', 'accepted', 'active', 'completed', 'paused', 'cancelled')),
  visit_times text,
  start_date date,
  created_at timestamptz not null default now()
);

create table mymeal.change_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  requested_by uuid not null references mymeal.users (id),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'approved', 'declined')),
  decided_by uuid references mymeal.users (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- consumption ----------
create table mymeal.consumption_logs (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  profile_id uuid not null references mymeal.health_profiles (id) on delete cascade,
  outcome text not null check (outcome in ('full', 'partial', 'skipped', 'unconfirmed')),
  source text not null check (source in ('verified', 'estimated')),
  kcal numeric check (kcal >= 0),
  protein_g numeric check (protein_g >= 0),
  carbs_g numeric check (carbs_g >= 0),
  fat_g numeric check (fat_g >= 0),
  logged_at timestamptz not null default now(),
  -- an unconfirmed meal adds nothing to intake (SAF-08)
  constraint unconfirmed_has_no_intake check
    (outcome <> 'unconfirmed' or (kcal is null and protein_g is null and carbs_g is null and fat_g is null))
);

-- ---------- money: gateway references only (NFR-09) ----------
create table mymeal.subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  status text not null default 'pending_payment' check (status in
    ('pending_payment', 'active', 'paused', 'cancelled', 'expired')),
  plan_kind text not null check (plan_kind in ('daily', 'weekly', 'monthly')),
  trial_ends_on date,
  gateway_ref text,
  created_at timestamptz not null default now()
);

create table mymeal.payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references mymeal.subscriptions (id),
  amount_paise bigint not null check (amount_paise >= 0),
  status text not null check (status in ('pending', 'captured', 'failed', 'refunded')),
  gateway_ref text not null,
  created_at timestamptz not null default now()
);

create table mymeal.invoices (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references mymeal.payments (id),
  invoice_number text not null unique,
  gateway_ref text,
  issued_at timestamptz not null default now()
);

create table mymeal.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references mymeal.users (id) on delete cascade,
  message text not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'whatsapp', 'sms', 'push')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- append-only logs (AC-DB-09) ----------
create table mymeal.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references mymeal.users (id),
  actor_role text,
  subject_profile_id uuid,
  subject_household_id uuid,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table mymeal.validation_log (
  id uuid primary key default gen_random_uuid(),
  rule_id text not null,
  plan_id uuid references mymeal.meal_plans (id),
  ingredient text,
  outcome text not null check (outcome in ('blocked', 'passed', 'escalated')),
  detail jsonb,
  created_at timestamptz not null default now()
);

create table mymeal.meal_status_events (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references mymeal.meals (id),
  status text not null check (status in
    ('scheduled', 'cook_accepted', 'preparing', 'prepared', 'served', 'confirmed_eaten', 'skipped', 'unconfirmed', 'partially_eaten')),
  actor_id uuid references mymeal.users (id),
  created_at timestamptz not null default now()
);

create function mymeal.forbid_change() returns trigger
language plpgsql as $$
begin
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_append_only before update or delete on mymeal.audit_log
  for each row execute function mymeal.forbid_change();
create trigger audit_log_no_truncate before truncate on mymeal.audit_log
  for each statement execute function mymeal.forbid_change();
create trigger validation_log_append_only before update or delete on mymeal.validation_log
  for each row execute function mymeal.forbid_change();
create trigger validation_log_no_truncate before truncate on mymeal.validation_log
  for each statement execute function mymeal.forbid_change();
create trigger meal_status_events_append_only before update or delete on mymeal.meal_status_events
  for each row execute function mymeal.forbid_change();
create trigger meal_status_events_no_truncate before truncate on mymeal.meal_status_events
  for each statement execute function mymeal.forbid_change();

-- indexes for the foreign keys the policies and screens filter on
create index on mymeal.households (owner_id);
create index on mymeal.health_profiles (household_id);
create index on mymeal.allergies (profile_id);
create index on mymeal.nutrition_targets (profile_id);
create index on mymeal.fasting_days (profile_id);
create index on mymeal.meal_plans (household_id);
create index on mymeal.meals (plan_id);
create index on mymeal.meals (recipe_id);
create index on mymeal.dietitian_reviews (plan_id);
create index on mymeal.assignments (cook_id, status);
create index on mymeal.assignments (household_id);
create index on mymeal.change_requests (household_id);
create index on mymeal.consumption_logs (meal_id);
create index on mymeal.consumption_logs (profile_id);
create index on mymeal.subscriptions (household_id);
create index on mymeal.payments (subscription_id);
create index on mymeal.notifications (user_id);
create index on mymeal.audit_log (subject_profile_id);
create index on mymeal.meal_status_events (meal_id);

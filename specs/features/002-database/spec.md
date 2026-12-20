# 002 Database and row-level security
Status: Built (migrations 0001-0005 applied; all tests pass)
Covers: SRS section 8 entities, NFR-01/02/03, SAF-02, SAF-10, FR-ADM-04, FR-ADM-09, FR-AI-10, FR-COOK-13, FR-ADM-19.

## Approach
Postgres (Supabase). Plain SQL migrations in `db/migrations/`, applied in order. Seed data in `db/seed/`. Tests run the migrations
against a real Postgres (pg-mem is not enough for RLS); see "Where it runs".
No ORM decision here; typed queries come with the feature that needs them.

## Tables (P1 only; P2 and P3 tables wait for their features)
`users`, `health_profiles`, `allergies`, `nutrition_targets`, `food_preferences`, `fasting_days`, `member_meals`,
`households`, `ingredients`, `recipes`, `recipe_ingredients`, `meal_plans`, `meals`, `dietitian_reviews`, `validation_log`,
`cook_profiles`, `availability`, `assignments`, `change_requests`, `meal_status_events`, `consumption_logs`,
`subscriptions`, `payments`, `invoices`, `notifications`, `audit_log`.

## Acceptance criteria
### Schema
- AC-DB-01 Every table above exists after running all migrations on an empty database, and the migrations run in order with no error.
- AC-DB-02 `users.role` accepts only customer, cook, dietitian, admin; admin staff have a sub-role (super_admin, operations, support, ai_quality) (FR-ADM-22).
- AC-DB-03 `health_profiles` has one row per person (account holder and each family member) and a consent record with a timestamp (FR-CUS-02).
- AC-DB-04 `ingredients.allergens` is nullable; null means "no declaration", and a `CHECK` rejects empty-string tags (SAF-02).
- AC-DB-05 `meal_plans.status`, `meals.status`, `assignments.status` and `subscriptions.status` allow only the lifecycle states in SRS 7.1.
- AC-DB-06 `nutrition_targets`, `meal_plans` and `meals` store `engine_version` and `prompt_version` (FR-AI-10).
- AC-DB-07 `consumption_logs.source` is `verified` or `estimated`; an unconfirmed meal has no intake values (SAF-08/09).
- AC-DB-08 `payments` and `invoices` hold gateway references only: no column can hold card or UPI data (NFR-09).

### Append-only
- AC-DB-09 `audit_log`, `validation_log` and `meal_status_events` reject UPDATE and DELETE for every role, including admin (NFR-03, FR-ADM-19).

### Row-level security (NFR-02, SAF-10)
- AC-RLS-01 A customer can read and write only rows of their own household; another customer's rows return nothing.
- AC-RLS-02 A cook can read only the meals, recipes and special-prep notes of households with an assignment to them in `requested`, `accepted` or `active`.
- AC-RLS-03 A cook cannot read `health_profiles`, `nutrition_targets` or conditions.
- AC-RLS-04 A cook cannot read a household's full address until the assignment is `accepted` (FR-COOK-13).
- AC-RLS-05 Only an admin can insert or update `assignments`; a customer can insert `change_requests` only (FR-COOK-03).
- AC-RLS-06 An admin or dietitian reads a health profile only through `read_health_profile(person_id, reason)`, which requires a reason and writes an `audit_log` row (who, role, customer, reason, time) (FR-ADM-09/15, SAF-10).
- AC-RLS-07 A dietitian or AI-quality admin can read flagged plans and write `dietitian_reviews`, but cannot read payments.
- AC-RLS-08 Support and operations admins cannot read health profiles (FR-ADM-22).
- AC-RLS-09 A plan with `medical_flag` cannot move to `confirmed` without a `dietitian_reviews` row with decision `approved`, and no assignment can be created from it (SAF-05). Enforced by a trigger.

### Seed
- AC-SEED-01 The seed loads a small verified sample of Indian ingredients (about 60), each with per-100 g nutrition and an allergen declaration, in the same shape as `lib/domain/fixtures.ts`.
- AC-SEED-02 The seed is labelled a sample, not a licensed IFCT dataset (open question in `00-product.md`).

## Where it runs (decided)
- Supabase project `mymeal-ai-platform` (ref `tjxggzqawexpbqcnafqp`, eu-west-1, organization Priyanshu Org), a new empty project.
  It replaces the earlier plan to share the old `MyMeal-AI` prototype project, which is no longer in the connector. The region is
  Ireland, not Mumbai; revisit for latency and data-residency before launch (NFR-10).
- All tables still live in a dedicated schema `mymeal`, so the app's tables never mix with Supabase's own `public` objects.
- AC-DB-10 Every statement in every migration is schema-qualified with `mymeal.`, and a test confirms none of the spec's tables exist in `public`.
- Tests are plain SQL files in `db/tests/`. Each is one `DO` block that raises `FAIL <AC id>` on a broken assertion and ends by raising
  `PASSED n assertions`, so all fixture rows roll back and nothing persists. They run through the Supabase SQL tool (no database
  password is held here). This replaces the earlier "Vitest and a throwaway schema" idea. Role checks use `SET LOCAL ROLE authenticated`
  with a fake JWT subject.
- Migrations are applied with the Supabase migration tool, and each file in `db/migrations/` is the exact SQL applied.
- A custom schema is not reachable through the Supabase API until it is added to "Exposed schemas" in the dashboard (Project settings, API). That is a
  settings change only you can make; it is needed from spec 003 on, not for this one.
- Supabase `auth.users` is the identity source; `mymeal.users` references it for role and profile (detail in 003).

## Open questions (defaults used)
- IDs: uuid v4 everywhere.
- Soft delete: none in P1. "Delete my data" (FR-CUS-09) is P2.

## Out of scope here
Screens, auth flows (003), AI calls (005), P2/P3 tables.

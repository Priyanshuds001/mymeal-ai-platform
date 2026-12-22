# Specs-driven development

Specs come first. Tests and code follow them, never the other way round. The source of truth for requirements is the
MyMeal AI SRS (FR-* and SAF-* IDs). Screen designs live in the App Designs prototype.

## Flow for every feature
1. **Spec** (`specs/features/NNN-name/spec.md`): requirement IDs covered, then numbered acceptance criteria (AC).
2. **Review**: product owner approves it. Open questions are answered or deferred in writing.
3. **Tests first**: one automated test per AC, named with the SRS ID. Watch them fail (RED).
4. **Build** the smallest change that passes (GREEN), then refactor. 80%+ coverage on `lib/domain`.
5. **Trace**: `specs/TRACE.md` maps every AC to its test and status. No AC is done without a passing test.

Status words: `Draft` · `Approved` · `Built` · `Changed`.

## Index
- `00-product.md` scope, roles, decisions, phases
- `01-architecture.md` stack and rules every feature follows
- `features/001-safety-core` targets, nutrition totals, allergen/diet/fasting rule engine, dietitian gate
- `features/002-database` schema, row-level security, seed (Changed by 006: cook plan visibility, direct customer writes)
- `features/003-auth-and-roles` sign-in, PIN, roles, permissions (Built)
- `features/004-onboarding-household` four-step onboarding, household members, fasting, consent (Built, part 1)
- `features/006-plan-review` weekly plan, swaps, skip and pause, confirm week, review of flagged plans (Built, part 1)
- `features/005-ai-engine-and-plan-generation` engine interface, plan generator, rule-based engine (Built)
- `features/009-meals-eaten-and-nutrition` confirm what was eaten, rate meals, eaten totals, nutrition views and score (Approved)
- `features/010-subscriptions-and-payments` trial, plans, UPI and card payments, invoices, pause and cancel (Approved)
- `features/013-customer-account` profile, my plan and cook change request, notifications, fasting day, help, privacy, export and delete (Approved)
- `features/011-groceries-pantry-family` grocery list, unavailable items and safe swap, Pantry, family page and link (Approved)
- `features/014-ai-assistant` chat assistant that proposes but never applies, photo questions with estimates, log as an estimate (Approved)
- `features/015-design-gaps` customer design gaps that need new stored data: work and exercise, per-person tastes, sex options, cook stars, remove fast day, address (Approved)
- `features/007-admin-operations` cook verification, assign a cook, today board, customers, complaints, safety and audit logs, team, homes (Approved)
- `features/017-admin-screens` remaining admin web screens: run the day, cooks, customers and team (Approved)
- `features/018-admin-insights-settings` cook performance, analytics, settings and AI configuration (Approved)
- `features/019-medicine-food-conflicts` dietitian review for listed medicines, and blocking foods from a dietitian-signed list (Approved)
- `reference/srs.txt` SRS text; `reference/design-screens.md` text of all 106 design screens
- `TRACE.md` acceptance criteria to tests
- `roadmap.md` the rest of P1, in build order

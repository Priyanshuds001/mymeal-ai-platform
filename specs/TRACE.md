# Traceability
| AC | Test | Status |
|---|---|---|
| AC-TGT-01..05 | lib/domain/targets.test.ts | Built |
| AC-NUT-01..04 | lib/domain/nutrition.test.ts | Built |
| AC-SAF-01, 02, 12, 14, AC-DIET-01, AC-FAST-01..03 | lib/domain/safety.test.ts | Built |
| AC-GATE-01..04 | lib/domain/safety.test.ts | Built |
| AC-DB-01..08, AC-DB-10 | db/tests/schema.test.sql (needs db/migrations/0001) | Built |
| AC-DB-09 | db/tests/append_only.test.sql (0001, 0002) | Built |
| AC-RLS-01..09 | db/tests/rls.test.sql (0001, 0002) | Built |
| AC-SEED-01, 02 | db/tests/seed.test.sql (0001, 0003) | Built |
| AC-AI-01..03 | lib/ai/inputs.test.ts, lib/ai/generate-plan.test.ts | Built |
| AC-AI-04, 08 | lib/ai/schemas.test.ts, lib/ai/generate-plan.test.ts | Built |
| AC-AI-05..07, 09..24 | lib/ai/generate-plan.test.ts | Built |
| AC-AI-25..27 | lib/ai/rule-based/rule-based.test.ts | Built |
| AC-AI-28 | lib/domain/sample-ingredients.test.ts | Built |

Run order for spec 002: apply `db/migrations/0001..0005` in order, then run each file in `db/tests/`. Each must end with
`ERROR: PASSED <n> assertions`; any `FAIL <AC>` message names the broken criterion. Tests roll back, so they are safe to re-run.

Last run (Supabase project mymeal-ai-platform): schema 46, append_only 12, seed 10, rls 48 assertions passed; security advisor clean.
The first RLS run caught a real bug (a cook or customer could call `read_health_profile()` because a NULL admin_role made the check
NULL); fixed in `0004_fix_health_read_null_check.sql`. `0005` pins the trigger function's search_path.

Spec 005 last run: 105 tests pass in 8 files (`npx vitest run`); line coverage of `lib/ai` and `lib/domain` is 99%. `tsc` reports one error,
in app/layout.tsx (`LayoutProps`, a Next.js generated type, not part of this work).

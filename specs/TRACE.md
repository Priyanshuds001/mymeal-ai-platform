# Traceability
| AC | Test | Status |
|---|---|---|
| AC-TGT-01..05 | lib/domain/targets.test.ts | Built |
| AC-NUT-01..04 | lib/domain/nutrition.test.ts | Built |
| AC-SAF-01, 02, 12, 14, AC-DIET-01, AC-FAST-01..03 | lib/domain/safety.test.ts | Built |
| AC-GATE-01..04 | lib/domain/safety.test.ts | Built |
| AC-DB-01..08, AC-DB-10 | db/tests/schema.test.sql (needs db/migrations/0001) | Written, not yet run |
| AC-DB-09 | db/tests/append_only.test.sql (0001, 0002) | Written, not yet run |
| AC-RLS-01..09 | db/tests/rls.test.sql (0001, 0002) | Written, not yet run |
| AC-SEED-01, 02 | db/tests/seed.test.sql (0001, 0003) | Written, not yet run |

Run order for spec 002: apply `db/migrations/0001..0003` in order, then run each file in `db/tests/`. Each must end with
`ERROR: PASSED <n> assertions`; any `FAIL <AC>` message names the broken criterion. Tests roll back, so they are safe to re-run.

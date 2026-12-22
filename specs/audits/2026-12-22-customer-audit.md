# Customer side audit, 22 December 2026

Reviewers: the `app-critic` agent (`.claude/agents/app-critic.md`) and ECC's security, health-safety, React and silent-failure reviewers. All read code only.
Verdict: **not ready to launch.** Severe code bugs are fixed below; the open items need a decision, an outside service or a screen that is not built.

## Fixed
| Problem | Fix |
|---|---|
| Screens kept the last visit's data, so one person's details could show, save or be removed under another (reproduced) | `apps/customer/src/fresh.tsx` rebuilds each screen per visit |
| "Remove from household" wrote nothing | `member/[id].tsx` calls `finish()` |
| Adding a person could fail on a real phone (no `crypto.randomUUID`); not tried on a device | fallback id in `lib/onboarding/submit.ts` |
| Account holder's Edit opened a form that always refused | goes to onboarding step 1 |
| "Safety checks passed" shown after an allergy was added | `safetyShown` in `lib/plan-review/plan.ts` |
| Weight-loss or gain pace ignored on plan screens | `paceOf` in `lib/plan-review/from-rows.ts` |
| Typed allergy or condition could not be removed; packed lunch and rock salt could not be unticked | `lib/onboarding/form.ts`, `from-rows.ts` |
| A failed read looked like "no home" or "no plan" | `context-from-client.ts` throws |
| New allergy did not flag a confirmed week (AC-ONB-26) | migration 0035 |
| Reaction reports in ratings missed | 0035, `looks_like_reaction` |
| Customers could write complaints and extra homes directly; unknown allergen tags accepted | 0035, 0036 |
| A plan made during a pause scheduled the paused days | 0035 |
| Smaller: fasting button opened onboarding, India date in billing, Android back, a notice promising to tell the team | app |

## Open, most serious first
1. The cook still sees meals after a new allergy or a withdrawn consent; nothing holds them (AC-PLN-24).
2. No admin or dietitian screen: flagged, child, pregnancy, condition and typed-allergy plans cannot progress.
3. No real sign-in (needs the SMS provider and Google IDs).
4. Data export and deletion requests are never carried out.
5. Pausing the subscription gives days back but does not stop meals.
6. Festival fasts are accepted and ignored.
7. Swaps can skip a newly needed dietitian review; medicines are ignored by the planner.
8. Children get adult calorie minimums; low-BMI weight loss is not refused (needs a dietitian's rules).
9. A stale draft plan cannot be rebuilt the same day, and overlapping plans are possible. Any household save marks every meal as needing a new check.
10. Home "Accept" saves nothing; a new person shows "Plan ready" before any plan includes them; the family dish choice and the "share allergy notes" switch reach nobody; the cook is "told" even when none is assigned.
11. Payments: abandoned checkout ends the trial; no renewal path; a held payment looks unpaid; no rate limits.
12. Lint fails (21 errors, mostly `any` in tests); 16 dependency advisories in the native app's tooling; no security headers.

Not covered: a real phone, screen readers, the live database's settings, ingredient and allergen data accuracy, cook and admin features.

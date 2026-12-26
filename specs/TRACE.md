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

## Spec 003 (auth and roles)
| AC | Test | Status |
|---|---|---|
| AC-AUTH-01..05, 11 | lib/auth/phone.test.ts, lib/auth/service.test.ts | Built |
| AC-AUTH-01..05, 07, 11 (customer app, server route `app/api/auth/phone`) | lib/auth/phone-sign-in.test.ts. Route tried against the live database with SMS off; a real code is not yet tested (needs the SMS provider). The cook app uses the same route since AC-AUTH-33. Direct calls to Supabase's own phone endpoint are not counted by these limits | Built, not live |
| AC-AUTH-12 | lib/auth/pin.test.ts, db/tests/auth.test.sql | Built |
| AC-AUTH-26 | lib/auth/permissions.test.ts, db/tests/auth.test.sql (same matrix) | Built |
| AC-AUTH-29 | lib/auth/session.test.ts | Built |
| AC-AUTH-30, 31 | lib/auth/app-access.test.ts | Built |
| AC-AUTH-32, 33 | lib/auth/phone-sign-in.test.ts, lib/auth/code-entry.test.ts | Built. A real text to a real phone is a live check (specs/SIGN-IN-SETUP.md) |
| AC-AUTH-34 | lib/auth/google-return.test.ts | Built. Real Google sign-in on a phone is a live check (specs/SIGN-IN-SETUP.md) |
| AC-AUTH-04, 05 (stored counters), 06, 07, 09, 10, 13..28 | db/tests/auth.test.sql (needs migrations 0001..0007) | Built |
| AC-AUTH-03, 08 | Supabase settings (code length, single use, expiry; confirm email): live check once the SMS provider exists | Open |

Last run: `npx vitest run lib/auth` 139 tests pass; `tsc` clean; db/tests/auth.test.sql 265 assertions pass, and schema 46, append_only 12, rls 48 still pass
on Supabase project mymeal-ai-platform after 0006 and 0007; the security advisor lists only the three intentionally policy-less tables (cook_credentials, auth_throttle, staff_invites).

## Spec 004 (onboarding and household), part 1
| AC | Test | Status |
|---|---|---|
| AC-ONB-01..07, 11..24, 26, 28 | lib/onboarding/member.test.ts, lists.test.ts, steps.test.ts, fasting.test.ts, changes.test.ts, to-household-draft.test.ts, service.test.ts | Built |
| AC-ONB-08..10, 13, 17, 25, 27, 29..32 | db/tests/onboarding.test.sql (needs migrations 0001..0009) | Built |
| AC-ONB-06, 07, 16, 19 (as screens: form parsing, saving a step, add/edit/remove a person, Household view, resume at the first incomplete step) | lib/onboarding/form.test.ts, submit.test.ts, values.test.ts, household-view.test.ts | Built, on the in-memory port |
| AC-ONB-33, 34 (screens) | on screen, in the Customer app | The web screens and their test were removed (spec 012) |
| Supabase adapter, sign-in guard, plan re-validation | part 2b | Open |

Last run: `npx vitest run` 21 files, 325 tests pass; `tsc` clean. Onboarding SQL test passed in parts (20 + 62 + 6 assertions) against 0009; rls subset (20) still passes; the security advisor lists only the three intentionally policy-less tables. Full schema, append_only, seed and auth files were not re-run after 0009.

## Spec 006 (plan review), part 1
| AC | Test | Status |
|---|---|---|
| AC-PLN-01..06, 08, 09, 12, 27, 34, 35 (rules, views, cut-off, targets) | lib/plan-review/views.test.ts, confirm.test.ts, skip-pause.test.ts, service.test.ts | Built |
| AC-PLN-07, 10, 11, 13..17 (swap, portion, skip, pause) | lib/plan-review/swap.test.ts, skip-pause.test.ts, service.test.ts; db/tests/plan_review.test.sql | Built |
| AC-PLN-18..26, 28..33 (confirm, gate, review, RLS, evidence) | lib/plan-review/confirm.test.ts, service.test.ts; db/tests/plan_review.test.sql (needs 0001..0011) | Built |
| Screens, Supabase adapter, server code that writes swap offers and eaters, route guards | part 2 | Open |

Spec 002 Changed by migration 0010: cooks read a plan only once it is confirmed, customers can no longer write meals or plans directly (only the audited functions), and a review that is not an approval needs a note. `rls.test.sql` fixtures were updated to match.

Last run: `npx vitest run` 31 files, 460 tests pass; `tsc` clean. `plan_review.test.sql` passed (83 assertions) after 0011; `rls.test.sql` passed (48). The security advisor lists only the three intentionally policy-less tables. `schema`, `append_only`, `seed` and `auth` SQL files were not re-run (they touch none of the changed tables or policies; checked by search).

Review follow-up (migration 0012): `plan_review.test.sql` now 101 assertions pass (health-change staleness for resume, swap and confirm; no direct plan writes; server-set review time; approval bound to plan version; no-eater, unsafe-flag, consent and running-medical-plan refusals). `npx vitest run` 31 files, 474 tests pass; `tsc` clean. `rls.test.sql` last passed (48) before 0012 and was not re-run after it.

### Spec 006 (plan review), part 2 started: screens on sample data
| AC | Test or check |
|---|---|
| AC-PLN-02, 14, 20, 22 (what the screens show) | `lib/plan-review/screen-view.test.ts` (13 tests) |
| AC-PLN-34 (Weekly plan, Today, Skip, Pause, Change screens) | Checked by hand in the preview: confirm, skip, swap and pause work. Not yet checked at 375 px or with a screen reader. |

Still open for part 2: the Supabase adapter (needs your keys), Home next-meal card, AI monitoring review screen (FR-ADM-18), route guards. The screens run on `lib/plan-review/dev-context.ts` (in memory, refuses to run in production).

### Spec 007 (admin operations), part A: cooks and assignments (rules and database)
| AC | Test or check |
|---|---|
| AC-ADM-01 (new actions in the permission table) | `lib/auth/permissions.test.ts`; `db/tests/auth.test.sql` matrix (updated, not re-run after 0013) |
| AC-ADM-02 (audit rows) | `db/tests/admin_cooks.test.sql` (review, assign and override rows) |
| AC-ADM-04, 05 (verification steps, reasons) | `lib/admin/verification.test.ts` (9); `admin_cooks.test.sql` |
| AC-ADM-06 (documents for operations and super admin only) | `admin_cooks.test.sql` (column revoked, `cook_documents()`) |
| AC-ADM-07 (only an approved cook holds a home) | `lib/admin/directory.test.ts`, `assignment.test.ts`; `admin_cooks.test.sql` (trigger) |
| AC-ADM-08, 09 (directory filters, no ranking, no distance) | `lib/admin/directory.test.ts` (8) |
| AC-ADM-10 (customers see no directory or overrides) | `admin_cooks.test.sql` |
| AC-ADM-12..15 (status path, accept, decline, clashes, replace) | `lib/admin/assignment.test.ts`; `admin_cooks.test.sql` |
| AC-ADM-16, 18 (one-day change, week schedule, all assignments) | `lib/admin/schedule.test.ts` (10); `admin_cooks.test.sql` |
| AC-ADM-19..21 (add, turn off, delete, stop after today) | `lib/admin/cooks.test.ts` (17); `admin_cooks.test.sql` |

Last run: `npx vitest run` 38 files, 584 tests pass; `tsc` clean. `admin_cooks.test.sql` passed 73 assertions on the project after migrations 0013 and 0014 (0014 fixed a clash error code found by the test).
Not covered in part A: AC-ADM-03 (deactivated admin, relies on 003's `is_active()` policy), the clash warnings for leave, availability and area (rules only, not in the database), `change_requests` decisions (AC-ADM-17).

### Spec 007 part A, admin web screens (`app/admin`, boards 061-064 and 099-102)
| AC | Test or check |
|---|---|
| AC-ADM-04, 05, 06 (verification) | `components/admin/screens.test.tsx`, `lib/admin/screens/views.test.ts` |
| AC-ADM-08, 09, 11, 14 (directory, assign, warnings with a reason) | `lib/admin/screens/views.test.ts`; `screens.test.tsx` |
| AC-ADM-16, 18 (week schedule, one-day change, all assignments) | same |
| AC-ADM-19..21 (add with name and PIN, reset, turn off, delete, stop after today, areas, dishes) | `lib/admin/screens/port.test.ts`; `screens.test.tsx` |
| Database for the screens | `db/migrations/0039_admin_screens.sql` (applied 2026-12-22 as `admin_screens`), `db/tests/admin_screens.test.sql` (21 assertions passed on the project; rolled back) |

The security advisor adds only the expected "signed-in users can call a security definer function" note for the eight new functions, each of which checks the admin role itself. On 2026-12-22 a super admin opened the screens in a browser on the live project (read only): they load with real data. The same day these saves were tried there on a made-up cook: add, the six checks, approve, dishes and area, new PIN, turn off and on, delete. Assigning, changing a cook and stopping an assignment have not been tried on live data. `lib/admin/screens/actions.test.ts` checks that a save drops the admin pages the browser already loaded. Not built: cook photo (part of AC-ADM-21), rating, on time, pay, message, pause, export, "ask for more". Visit times per meal are fixed in `lib/admin/screens/data.ts` (breakfast 08:00, lunch 11:00, snack 16:00, dinner 18:30) because the design has no time field.

### Spec 007 (admin operations), part B: oversight (rules and database)
| AC | Test or check |
|---|---|
| AC-ADM-22, 23 (today's board, late and no show, visits without a cook) | `lib/admin/board.test.ts` (12) |
| AC-ADM-24, 25 (customer search, profile without health, pause or cancel service) | `lib/admin/customers.test.ts`; `db/tests/admin_oversight.test.sql` (`set_service`) |
| AC-ADM-26 (reveal health with a reason, audited, no values in the log) | `customers.test.ts`; `admin_oversight.test.sql` (`reveal_health`) |
| AC-ADM-28, 29 (complaints queue, clock from type, actions) | `lib/admin/complaints.test.ts` (12); `admin_oversight.test.sql` |
| AC-ADM-30 (suspend and reinstate a cook, visits flagged) | `complaints.test.ts`; `admin_oversight.test.sql` |
| AC-ADM-31..33 (safety log, audit log: who reads, nobody edits) | `lib/admin/logs.test.ts`; `admin_oversight.test.sql` (policies, append-only) |

Last run: `lib/admin` and `lib/auth` suites pass. `admin_oversight.test.sql` passed 59 assertions on the project after migration 0015.
Not covered in part B: AC-ADM-27 (revealed details gone on leaving the page) is a screen check. Screens and the Supabase adapter wait for your keys. Since then `auth`, `rls`, `plan_review`, `append_only`, `schema`, `seed` and `plan_adapter` SQL tests were re-run and pass (three fixtures updated: only an approved cook holds a home), and the security advisor shows no new findings.

### Spec 007 (admin operations), part C: team, roles, homes (rules and database)
| AC | Test or check |
|---|---|
| AC-ADM-34 (invite, change role, switch off; last super admin stays) | `lib/admin/team.test.ts` (12); `db/tests/auth.test.sql` (invite, role change, last super admin) |
| AC-ADM-34 (dietitian invited, changed and turned off) | `lib/admin/team.test.ts`; `db/tests/dietitian_and_tidy.test.sql`, browser |
| AC-ADM-35 (what each role can do, read only) | `team.test.ts` (matrix comes from the permission table); `permissions.test.ts` |
| AC-ADM-36 (Home page, health hidden until revealed) | `lib/admin/homes.test.ts` |
| AC-ADM-37 (no admin consent; "Consent needed" and not planned) | `homes.test.ts`; `db/tests/admin_homes.test.sql` (consent insert refused for every admin role). Add and edit use 004's audited functions, tested in `onboarding.test.sql` |
| AC-ADM-38 (delete home; erasing is AC-DEL-01 to 09) | `homes.test.ts`; `admin_homes.test.sql` (`delete_home`: service stopped, visits cancelled, future meals skipped, past and served meals kept, audit without health values) |

Last run: `lib/admin` and `lib/auth` suites pass. `admin_homes.test.sql` passed 18 assertions on the project after migration 0018 (applied to the project as `admin_homes`).
Not covered in part C: the screens and the Supabase adapter (wait for your keys); erase (waits for the privacy spec); `onboarding.test.sql` was not re-run after 0013 to 0018.

### Spec 004 / 006 part 2b: onboarding adapter (AC-ONB-35, 36)
| AC | Test or check |
|---|---|
| AC-ONB-35 (whole household saved together; an older copy refused) | `db/tests/onboarding_adapter.test.sql` (start once, whole save, stale version refused and nothing changed, another customer refused, version bumped); `lib/onboarding/from-rows.test.ts` (9); `lib/onboarding/supabase-port.test.ts` (load, version, refusals mapped to plain codes) |
| AC-ONB-36 (consent and change records in the same transaction) | `onboarding_adapter.test.sql` (consent and change rows written by the save; a refused save leaves no person, no consent, no version bump; removal withdraws consent and keeps the records); `supabase-port.test.ts` (nothing written until `flush`, then one call; consent alone writes the current answers; no second write) |
| AC-ONB-08, 13 (still hold on the new path) | `onboarding_adapter.test.sql` (health details refused without consent; an admin's allergy mapping is not duplicated or undone by the next save) |

Last run: `onboarding_adapter.test.sql` passed 26 assertions on the project after migration 0017 (applied as `onboarding_adapter`). Full suite 781 tests, `tsc` clean. Signed out, `/household`, `/onboarding/*` and `/plan` redirect to `/sign-in`.
Not covered: the signed-in flow end to end (needs a test user and the service-role key), the older SQL tests after 0016 and 0017, and the 375 px and screen-reader checks. Household-level answers sit on the account holder's `food_preferences` row (a design choice, no new table). Two tabs creating a household at the same moment could in theory make two (no unique rule on `owner_id`); worth a constraint later.

### Spec 005 / 006 part 2b: plan generation on the real database
| AC | Test or check |
|---|---|
| AC-PLN-40 (a passed plan is saved in one call; a rejected plan leaves nothing) | `lib/plan-review/generation.test.ts` (10): one `save_generated_plan` call; rejected plan not saved and escalated to the validation log with no plan id; save failure reported and no log rows written; `db/tests/plan_adapter.test.sql` (all-or-nothing, service role only) |
| AC-AI-24 (one generation per household and start date at a time) | `generation.test.ts` (second request while the first runs gets `already_running`; a plan already starting that day is returned, not remade) |
| AC-PLN-14 (changed 23 Dec 2026 at the customer's request: a plan may start today; meals too close are left out, and meals past their 6 pm change time are cooked as planned) | `start-date.test.ts`, `generation.test.ts` (chosen dates, passed meals, confirmed weeks) |

Last run: full suite 791 tests, `tsc` clean. The "Make my plan" button on `/plan` calls `generateMyPlan` (`lib/plan-review/generate-live.ts`), which is wiring and has no unit test of its own; it needs the service-role key and a signed-in user to run for real.
Not covered: the engine is still the rule-based one (005b adds the language-model adapter); a rejected plan reaches staff only as a `validation_log` row (no review-queue table or screen yet: FR-ADM-18); the start date rule and in-process lock are single-server (the `findPlan` check is the cross-server guard, not a database constraint).

### Spec 012-A: native apps foundation (AC-NAT-01 to 06)
| AC | Test or check |
|---|---|
| AC-NAT-01 (shared rules import no React, Next.js or server Supabase code) | `lib/shared-core.test.ts` (scans every non-test file in `lib/` except a listed set of web-only files: no react, next, `@supabase/ssr`, server or admin client, or `current-user`; `@supabase/supabase-js` only as a type; no service-role name). The full suite (817) passes unchanged |
| AC-NAT-02 (session in secure storage, survives closing) | `lib/auth/secure-session-storage.test.ts` (8): long sessions split under the 2 KB limit and rebuilt, multi-byte text, stale pieces dropped, odd key characters. The app wires it as Supabase's `storage` in `apps/customer/src/supabase.ts`. Not yet run on a real phone |
| AC-NAT-04 (no service-role key in the app) | `lib/shared-core.test.ts` (scans `apps/customer`: no service-role text in any source, config or env file; `.env` files are git-ignored); `lib/supabase/native-env.test.ts` (6): only the address and publishable key, refuses a service-role-looking `EXPO_PUBLIC_` setting without echoing it. The Android bundle had no `SUPABASE_SERVICE_ROLE_KEY` text |
| AC-NAT-05, 06 (signed-out and wrong-role people are kept out) | `lib/auth/native-guard.test.ts` (5) on top of `decideAccess`; `apps/customer/src/app/(app)/_layout.tsx` applies it to every screen in the group. Not yet run on a real phone |
| AC-NAT-03 (cook PIN sign-in) | Not built here: it belongs to the cook app (012-C) |

Last run: full suite 817 tests, root `tsc` clean, `apps/customer` `tsc` clean, and `expo export --platform android` bundled 1,192 modules, so Metro resolves the shared rules through `@core/*`.
Changes from the spec as written: (1) the shared rules stay in `lib/` instead of moving to `packages/core` (moving about 50 imports gained nothing; the boundary is enforced by the test instead); (2) the Customer app has the same development email and password sign-in as the web app until the SMS provider exists (AC-PLN-42 still gates it: development builds with `EXPO_PUBLIC_DEV_SIGN_IN=1` only); (3) `apps/web` was not created: the Next.js app stays at the repository root.
Not covered: sign-in on a real phone or emulator (needs Expo Go and your test user), phone-code and Google sign-in (need the SMS provider and OAuth client IDs), and the `npm audit` notes in the Expo build tooling (three moderate findings; the suggested fix would downgrade Expo).

### Spec 012-B (part 1): shared data layer, plan API route, first native screens (AC-NAT-07 to 09)
| AC | Test or check |
|---|---|
| AC-NAT-07 (screens use the existing builders, not copies) | `lib/onboarding/context-from-client.test.ts` (4) and `lib/plan-review/context-from-client.test.ts` (4): the web and the phone now build their household and plan from the same two functions (`onboardingFrom`, `planContextFrom`); the web `live-context.ts` files are thin wrappers. The native Household and Plan screens call `buildHouseholdView` and `buildWeekView` directly. Not yet seen on a real phone |
| AC-NAT-08 (Make my plan asks the server; sign-in lost loses nothing) | `lib/auth/bearer.test.ts` (3); `app/api/plan/generate/route.ts` checked by hand: no token or a bad token gives 401 `sign_in`, the OPTIONS answer carries the CORS headers, and the household comes from the token only. The service-role key stays on the server (`generate-live.ts`) |
| AC-NAT-09 (same rules as the web) | `lib/plan-review/error-words.test.ts` (4): one set of plain sentences for the web and the app (moved out of the web actions, unknown codes get a safe sentence). The cut-off, consent and stale-version rules are untouched and still run in the shared code the app imports |
| AC-NAT-01, 04 (still hold) | `lib/shared-core.test.ts` now also lists `bearer-client.ts` as web-only; the new shared files pass the same checks |

Last run: full suite 833 tests, root `tsc` and `apps/customer` `tsc` clean; the app bundles for web (1,060 modules).
Not covered yet: the Household and Plan screens signed in end to end on a phone, the onboarding forms (steps 1 to 4), the Today, Meal (swap and portion) and Pause screens (swaps need a server route, like Make my plan), and the 375 px and large-text checks (AC-NAT-10). `npm run lint` has 21 errors that were there before this work (mostly `any` in older tests).
Note: the shared plan code imports `zod`, so the app installs the same version (4.6.7) and `metro.config.js` points at it. The shared database client type is now `PlanClient` (a shape), because the web app and the app each install their own copy of the Supabase library and their types do not match.

### Spec 012-B (part 2): native onboarding forms, steps 1 to 4 (AC-NAT-07, 09, 10)
| AC | Test or check |
|---|---|
| AC-NAT-07 (same questions, same rules as 004) | `lib/onboarding/form-spec.test.ts` (8): the four steps' fields live in one shared spec, and every option offered (sex, goal, pace, activity, meals, visit windows, fasting, diet, allergies, conditions, cuisines, spice, oil, kitchen) is one the existing parsers in `form.ts` accept; pregnancy and breastfeeding appear only when `offerFlags` is true; consent is asked on steps 1 and 3 only. `lib/onboarding/form-like.test.ts` (8): the app's field values become a `FormLike`, and the existing prefill functions (`aboutValues`, `dayValues`, `foodValues`, `tastesValues`) round-trip through the existing parsers. The phone calls the same `submit.step` the web calls |
| AC-NAT-09 (save and refusal behave as on the web) | `lib/onboarding/step-flow.test.ts` (10): a step opens filled from what is saved, with consent read from the consent records; the save always runs even when the rules refused (a ticked box is a decision); a failed or stale save shows a plain sentence and wins over field errors; an unknown step never reaches the rules |
| AC-NAT-10 (labels, roles, 48 pt rows) | `apps/customer/src/fields.tsx`: every field has a visible label, radios and checkboxes carry roles and checked state, refusals sit under the field with the alert role, rows are at least 48 points tall. Checked by reading the code only; not yet run with a screen reader or large text |
| AC-NAT-05 (guard) | Seen in the preview: opening `/onboarding/1` signed out goes to the sign-in screen |

Last run: full suite 859 tests, root `tsc` and `apps/customer` `tsc` clean.
Not covered yet: the four steps run signed in end to end in the preview or on a phone (needs the test user's sign-in), add and edit a person (the household screen still does not offer it), and the other screens: Today, Meal swap and portion, Pause. The web screens still hold their own copy of each question and option list; `form-spec.ts` says so, and a change to a question must be made in both places.

### Spec 012-B (part 3): native Today, Meal (swap and portion) and Pause screens (AC-NAT-07, 08, 09, 10)
| AC | Test or check |
|---|---|
| AC-NAT-07 (same builders, not copies) | `lib/plan-review/swap-offers.test.ts` (8): the checked alternatives for a meal are drawn by one function, `swapOffers`, which the web Meal page and the phone's server route both call (offer id, name and calories per person; no safe option stays "this dish stays"; every refusal in the shared plain words; an unknown code never shows a database code). Today uses `todaysMeals` and the Week and Today screens share one `MealRow`, so the Change and Skip buttons appear only when the rules' `canChange` and `canSkip` allow |
| AC-NAT-08 (server route; sign-in lost loses nothing) | `app/api/plan/swaps/route.ts` and `lib/auth/token-customer.ts` (the token check now shared by both routes). Checked by hand against the running web server: no token and a bad token both give 401 `sign_in`, OPTIONS gives 204 with the CORS headers. The meal asked about is the only thing taken from the request; the plan comes from the token. The server key stays on the server (`serverOfferSwaps`) |
| AC-NAT-09 (same rules as the web) | The phone chooses a swap, changes a portion, pauses and ends a pause through the same `ctx.actions` the web uses, so the 6 pm India cut-off, consent and "changed somewhere else" checks run in the database exactly as before. `lib/plan-review/month-grid.test.ts` (11, added in part 4): the Pause screen's calendar picks a first and last day, and the existing `validatePause` still decides the rest |
| AC-NAT-10 (labels, roles, 48 pt rows) | Every button and text box on the three screens has a label (`Use <dish>`, `Smaller portion for <name>`, `First day`, `Last day`, `New last day`); headings carry the header role; messages carry the alert role. Checked by reading the code only; not yet run with a screen reader or large text |
| AC-NAT-01, 04 (still hold) | `lib/shared-core.test.ts` lists `token-customer.ts` as web-only; the Android bundle (4.1 MB) holds no `SERVICE_ROLE` text. Opening `/today` signed out in the preview goes to sign-in |

Last run: full suite 872 tests, root `tsc` and `apps/customer` `tsc` clean; `expo export --platform android` bundles.
Not covered yet: the three screens signed in end to end (needs the test user's sign-in), and the swap route with a real token (only the refusals were run). The web Meal page now uses `swapOffers` too, so its refusal sentence for `save_failed` is the shared one ("We could not save that. Nothing was changed. Please try again.") instead of its own swap wording. Add and edit a person is still not offered on the phone.

### Spec 012-B (part 4): restyle to the design file, calendar Pause, Add a person (AC-NAT-07, 09, 10)
Target: every screen follows the attached design file ("MyMeal AI App Designs (Customer, Cook, Admin)"), not our own styling. Tokens read from it: page `#F0F1F5`, text `#12142A`, dark `#0E1020`, lime `#5FA21A`, lime tint `#EAF4D9`, card radius 20, navy pill buttons 52 high, Plus Jakarta Sans.
| AC | Test or check |
|---|---|
| AC-NAT-07 (same rules) | `lib/onboarding/form-spec.test.ts` (14, 6 new): the two-part person form (`personSpec`) offers only values the existing parsers accept; household-wide questions stay out. `lib/onboarding/person-flow.test.ts` (9): load and save a person through the shared `submit.person`, the holder cannot be edited this way, a refusal returns to the right part. `lib/plan-review/month-grid.test.ts` (11): Monday-first month grid, range picking and summary |
| AC-NAT-10 | Fields keep labels, roles and checked state in the new style; calendar days carry spoken labels. Code reading only |

Last run: full suite 893 tests (day-input's 5 removed, 26 added), root and app `tsc` clean, Android export bundles with no `SERVICE_ROLE` text.
Seen in the preview against the design: Home, Household, Add a person (step 1). Not yet compared: Week, Today, Meal, Pause, onboarding, step 2.
Known gaps against the design: no food photos, ring charts, icons or bottom tab bar; sex offers only female and male; cuisines, spice and meals at home are household-level so they are not on Add a person; sign-in uses email and password until an SMS provider exists. Cook and Admin boards not started.

Part 4 follow-up (signed in, real data): Make my plan ran end to end through `/api/plan/generate` with a phone token and saved a plan. The phone could not read it back because `lib/plan-review/from-rows.ts` insisted on a birth date while onboarding (and the phone) store an age in years. `from-rows.test.ts` (+2): an age with no birth date is complete, neither is still refused. Week now shows the design's person tabs, dark calorie card (planned against the target, with carbs, fat and protein), the green safety strip and the Skip or pause and Fasting day pills, all from the shared `personTab`, `dayTotals` and `calculateTargets`. Full suite 895 tests. Still not seen against their boards: Today, Meal swap, onboarding, Add a person step 2.

### Spec 013 (part A): app shell, Notifications, My plan, Profile, Fasting day (AC-ACC-09, 10, 13, 16 to 20)
Target: the design file's bottom bar and the boards "Notifications", "My plan" (Lean and Green), "Profile" and "Fasting day".
| AC | Test or check |
|---|---|
| AC-ACC-09 (one open change request) | `db/tests/account.test.sql`: a second open request for a household is refused (23505), another household is not blocked, a new one is allowed after a decision, and a request for someone else's home is refused. `lib/account/my-plan.test.ts`: reason length and the "already open" message |
| AC-ACC-10 (cook shown only once accepted) | `db/tests/account.test.sql`: `my_cook()` returns nothing for a requested cook, the name once accepted, nothing for another household, and has no phone column. `lib/account/my-plan.test.ts`: `cookCardFor` |
| AC-ACC-13 (notice target from a fixed list) | `db/tests/account.test.sql`: a free link or unknown kind is refused by the check constraints. `lib/account/notifications.test.ts`: `routeFor` opens only built screens |
| AC-ACC-16 (fasting) | `lib/account/fasting.test.ts`: next fast date, weekday summary. The screen saves through the same `runStep(2)` or `runPerson` as onboarding, so the safety rules are 004's. Saved and reverted once in the preview |
| AC-ACC-17 to 20 (Profile) | `lib/account/profile.test.ts` (4): plain-word sections, "Not set" for missing answers, no health detail without consent, which edits wait for a person |
Seen in the preview against the boards: bottom bar and Weekly plan header, My plan (real data), Profile (real data), Fasting day (toggle, weekday, save). Notifications shows its empty state only: no real notice exists to draw the grouped cards yet.
Last run: full suite 920 tests, root and app `tsc` clean, Android export bundles with no `SERVICE_ROLE` text, `account.test.sql` 12 assertions.
Not done yet: "Pick a date" and "Next upcoming date" on Fasting day (saved rules support only weekly and festival), the upvas-day and together views of the Weekly plan, a dedicated Skip meals screen, Person profile remove, the design's option cards on Fasting day (chips used), and a screen-reader pass.

Phase 1 review fixes (ECC security-reviewer and react-reviewer): `0020_account_hardening.sql` (applied) stops a customer rewriting anything on a notice except `read_at`, stops a customer inserting a request with a decision already set, gives the "cook accepted" notice its kind and target by trigger, and makes `my_cook()` skip a turned-off cook; `account.test.sql` now holds 17 assertions for these. The app: a load that finishes late no longer overwrites newer data, `my_cook` and request-read errors now show an error instead of a false "assigning your cook", notice updates report failures, person chips are disabled while saving, tap targets gained hit slop, and the Fasting day on/off control is a switch.
Open from the reviews: the Profile note "A person will check this before your plan is confirmed" comes from spec 013; I have not confirmed that saving through the 004 steps queues a re-review, so that needs checking before it is called true.

### Spec 009 (parts A and B): confirm what was eaten, rate a meal, daily remaining (AC-EAT-01 to 04, 06 to 14, 17, 27)
Target: the design file's boards "Today's meals", "Rate your meal" and "Rate breakfast".
| AC | Test or check |
|---|---|
| AC-EAT-01, 07 | `db/tests/consumption.test.sql`: a meal that is not served is refused (23514), a served one is accepted, another household is refused (42501), a person who does not eat the meal is refused, a customer cannot write a log row directly. `lib/consumption/consumption.test.ts`: `canConfirmMeal` and its three reasons |
| AC-EAT-03 | `consumption.test.sql`: a customer cannot write `unconfirmed`. `consumption.test.ts`: `eatenFigures` gives no figures for unconfirmed |
| AC-EAT-04, 08 | `consumption.test.ts`: Partly needs a share (half 50%, most 75%), skipped is zeros. `consumption.test.sql`: skipped stores zeros, absurd figures are refused (22023) |
| AC-EAT-06 | `consumption.test.sql`: a change adds a row and keeps history, the newest row wins, a change after 48 hours is refused, a log row cannot be rewritten |
| AC-EAT-09 to 12 | `consumption.test.sql`: not served or six stars refused, an edit replaces the one rating and names the cook, another household refused, direct writes refused, the owner reads their rating and the cook reads none, a reaction comment opens one allergy_safety complaint (1 hour clock) and an ordinary comment does not. `consumption.test.ts`: `validateRating` and the allergy word list |
| AC-EAT-13, 14, 17 | `consumption.test.ts`: `dayIntake` counts only full and partial, `remainingLine`. Screen: Goal − Confirmed = Remaining strip, "confirmed" wording, "guide, not medical advice" line |
| AC-EAT-27 | Each action is disabled while saving; failures show a plain sentence and change nothing |
| AC-EAT-28 the dish that was cooked | `lib/consumption/confirm.ts`, `apps/customer/src/consumption-data.ts`, `nutrition-data.ts`; `lib/consumption/cooked.test.ts`, browser |
Migrations 0021, 0022 and 0023 applied. `consumption.test.sql`: 34 assertions pass.
Seen in the preview: Today's meals loads with the calorie strip and empty state. The confirm buttons and Rate screen were NOT seen live, because the test plan has no meal dated today and no cook can mark one served yet (spec 008 not built); they are covered by the SQL and unit tests only.
Honest limit: the calorie and macro figures are computed on the phone from the plan and sent to `confirm_meal`; the database only bounds them (kcal 3000, protein 300, carbs 600, fat 300). They are the customer's own self-report, not a verified record.
Last run: full suite 939 tests, root and app `tsc` clean, Android export bundles with no `SERVICE_ROLE` text.
Not done yet: AC-EAT-05 (cook's leftover note, needs spec 008), AC-EAT-15 (Home progress), AC-EAT-16, AC-EAT-18, and part C (Nutrition tabs, score, Meal history, report), which needs the nutrient dataset.

Phase 2 review fixes (ECC database-reviewer and react-reviewer): `0023_consumption_hardening.sql` closes a real hole, where a customer could record their own "served" event with any time and so open confirming and rating at will. Now only the cook assigned to the home can record a status, and the database sets the time. It also lets a cascade delete (removing a person) work while direct deletes stay refused, makes the serve-time helper internal, adds the newest-row index, credits the cook who served, widens the reaction word list, and stops a repeated comment opening a second safety complaint (7 new assertions). The app: a second quick tap no longer saves twice, "Same for everyone" reports who failed and skips people already answered, a meal with no planned figures cannot be confirmed, tap targets are 44 high, Today refreshes when you come back from Rating, and the calorie strip has a spoken summary.
Open from the reviews: the Partly share is not shown after saving, quantity and answer groups lack radio and group roles, a failed refresh after saving leaves old buttons, and the word list will flag ordinary comments such as "the fish was great", which is the safer side for a safety queue.

### Spec 010 (Phase 3): plan and payment, built with the gateway switched off until keys exist (AC-SUB-01 to 22)
Rules (`lib/billing`, 26 tests plus a scan that no card or UPI detail is stored): plan prices and "Total today", the subscription lifecycle and its labels, credit days, access, invoice numbers, and the payment gateway adapter (signature check, event reading, masked label, hosted payment page). Database (`0024` to `0027`, applied live; `db/tests/billing.test.sql`, 50 assertions, 48 passed live before two read checks were added): prices and trial length are read-only to customers, a customer cannot write a subscription, payment or invoice at all, the amount always comes from `plan_prices`, each gateway event is handled once, and only the service role records a payment. The webhook (`app/api/billing/webhook`) checks the signature before reading anything; checkout (`app/api/billing/checkout`) takes only the plan kind. Screens: Choose a plan and Subscription (boards 25 and 26), linked from Profile.
Review fixes (ECC security, database, react and accessibility reviewers): `0027` stops a late or out-of-state capture from reviving an ended plan or looping the gateway's retries (kept for review instead), compares every capture with the database price, ignores a replayed failure, expires a paid plan that lapsed with no event, blocks pausing during grace, and refuses free captures. The app: Pay now for an unpaid checkout, a double-tap guard, a web-safe cancel confirm, refresh on return, a first-priced default once the trial is used, and several accessibility labels.
Last run: full suite 976 tests, root and app `tsc` clean.
Not done: live payments (needs Razorpay test keys in the server `.env.local` and prices in `plan_prices`); tax lines and invoice download (need business details); autopay (the daily expiry and reminder job came with 0106); plan generation is not gated; the Pay with choice is only shown, the customer picks on the partner's page; a retry on a pending checkout does not cancel the earlier payment link (a payment for it is held for review); starting a checkout cancels an unused trial; the Subscription screen was seen only in its no-plan state; `limeDark` text is 3.7 to 4.25:1 (below 4.5) because it is the design file's own colour, so it is left for your decision; credit-day and proration defaults need your sign-off.

### Spec 013 (part B, Phase 4): Help and support, Raise a complaint, Privacy and data (AC-ACC-19 to 30, partly)
Rules (`lib/support`, 14 tests): complaint categories and form checks, topic search, ticket numbers, the three consent switches, and honest delete and export wording. Database (`0028`, `0029`, applied live; `db/tests/support_privacy.test.sql`, 33 assertions passed on 0028, and a 12-assertion re-run passed on 0029): a customer reads only their own tickets and never staff notes, a reaction or allergen word makes a safety complaint in the safety log at once, five open complaints at most, consent changes are append-only, export and delete are recorded as requests (a second tap is the same request), delete takes a 14-day wait (never before a paid period ends) and can be cancelled. Screens: boards 29, 30 and 31, linked from Profile.
Review fixes (ECC react and database reviewers): wording no longer promises a file, an e-mail, an in-app notice or an erase date the system does not keep; the meal can be set to none; billing complaints no longer carry a meal; the page loads once, not twice; results show next to the control; radio roles on the category chips. `0029`: the cap and export and delete requests are serialised, the safety word list is wider (diarrhea, dizzy, faint, doctor and more), the delete date waits for a paid period, and new user links no longer block the erase job.
Last run: full suite 988 tests, root and app `tsc` clean.
Not done: photo upload and storage; the export file job and the "ready" notice; the erase job after the wait, sign-out everywhere and stopping scheduling; telling the cook; the recent sign-in step; cancelling a delete does not bring back a cancelled trial or unpaid checkout; a customer can still insert a complaint straight into the table (0015's older rule, kept for its tests), skipping the cap and word list; the help answers are not written (they need your list); the word list leans wide, so "the milk was late" also lands in the safety log; the screens were seen only for layout, not with a real ticket or after pressing Delete.

### Spec 011 (part 1): grocery, swap and Pantry rules (AC-GRO-02, 03, AC-UNA-02, AC-PAN-01 to 04, rules only)
Rules (`lib/groceries`, 17 tests): the week's list added up from confirmed meals (skipped meals ignored, unknown ingredients left out, millilitres for oils and milk, rounded up to buyable amounts, grouped Vegetables, Dairy and protein, Pantry), item states and the "n of m ready" and "n items left to buy" lines, the safe swap (candidates from the verified table, each checked by the 001 safety core against every eater, protein kept within 15%, nothing offered when no one-size-fits-all swap exists), and the Pantry's three words, counts, filters and "Add n items" list.
Not built yet: the database (grocery lists, swap re-check, family links, WhatsApp outbox), the Groceries and Pantry screens, the family page, the admin Unavailable items screen and the WhatsApp send. The pack sizes are a default (50 g under a kilo, 100 above) until you give real ones. The jar-level mapping assumes spec 008's five levels; the stock step itself is not built.

### Spec 011 (part 2): grocery, Pantry, unavailable-item and family-link database (AC-GRO-01, 03 to 05, AC-UNA-01 to 08, AC-PAN-01 to 03, AC-FAM-01 to 08)
Database (`0030`, applied live under the earlier database authorisation; `db/tests/grocery_family.test.sql`, 65 assertions passed live): grocery lists and items are read and changed only through checked functions (customers have no table access), only for confirmed or in-progress weeks, and a re-save never takes back an item the customer marked. A swap is proposed only by the server, can be used once, expires after a day, is audited, and is cancelled by Keep. Sending the list tells the cook. Stock checks are written only by the server, the newest check wins, and Add to list is safe to repeat. Family links: a long random token stored only as a hash, 90 days, one live link per home (a new one kills the old), switches per ability, a wrong, off or expired link all fail the same way, and the family view returns no health or nutrition field and the cook's first name only. Menu choice is refused after the cook starts; a family report always lands in complaints (source `family_link`), a reaction word puts it in the safety log, five open at most. Admin: the Unavailable items list and the queued WhatsApp message need the `whatsapp` permission; the message is kept as "not connected" with an in-app notice to the owner; only YES applies the swap, and a second or other reply changes nothing.
Security advisor after 0030: only the customer and admin functions I meant to expose show as callable; the service-only family functions do not.
Review fixes (ECC database reviewer, `0031`, applied live; `grocery_family.test.sql` now 87 assertions passed live): a reaction report always gets through (the open-report cap applies only to ordinary complaints, safety reports have a 20-a-day guard, on both the customer and family paths, with one shared and wider word list); a late YES is recorded and applies nothing instead of failing, so the provider stops retrying; a swap is refused if the home's allergies, diet or conditions changed after the server checked it; lock order is item then swap, and an item has one live proposal; a swap cannot land on an unavailable item, or on the same ingredient; a family link stops when the owner is switched off, and a new token no longer switches a link back on; one live WhatsApp message per swap; the list can be sent to the cook once every 5 minutes and not when empty; a stock check must come from the assigned cook; menu options are checked (2 to 4, different, 1 to 120 characters, meal not started); the Unavailable items list shows only the current plan.
Left as is, for your decision: customers cannot make or revoke their own family link (staff only, as spec 011 says); a retention job for stock checks and WhatsApp messages; the server must still throttle family-link calls by token and by address.
Not done: security review of 0030 and 0031; the server routes (propose swap, family page with rate limiting); Family Rate (AC-FAM-05) is not in the database yet; the Groceries, Pantry and family screens; the admin screens; the WhatsApp send and webhook (needs a provider).

### Spec 011 (part 3): server routes for swaps and the family page (AC-UNA-02, 04, AC-FAM-02, 03, 04, 06)
Rules and routes (`lib/groceries/swap.ts` and `swap-route.ts`, `lib/family`, 23 new tests; full suite 1030 tests, root and app `tsc` clean):
- `POST /api/groceries/swap` (phone, sign-in token): the item must be the caller's own and marked unavailable (read as the caller); only then does the server read the week's remaining meals and everyone's health details, and run the safety check for the whole item (the same replacement must pass in every remaining meal that uses it, grams added up and scaled by servings, fasting days applied). It stores the proposal with the server key and returns only the replacement's name, quantity and the check sentence. No safe swap: nothing is stored and the plain sentence is returned (the admin Unavailable items list already shows the item).
- `POST /api/family` (no sign-in; the token is sent in the body): actions meals, choose and report. A wrong, malformed, switched-off or expired link all return the same 404 "link_not_working"; a malformed token never reaches the database. The meals reply is an allow-list (id, date, slot, dish, status, cook's first name, options, chosen), so a field added to the database function later cannot leak. Limits: 60 a minute per address, 30 a minute per link, 5 reports an hour per link. Replies are `no-store` with no referrer.
Seen live: a well-formed wrong token and a malformed token both returned `404 link_not_working`; a bad action returned 400. The swap route and a real family link were not called end to end (they need a signed-in phone and a made link).
Not done: the second half of AC-UNA-03 (using a swap does not yet change the plan's meals, only the grocery list; that is a plan change through 006); the limiter counts in one server process's memory, so on several copies it is looser than written (the database's caps are the hard limits); who sends menu options to a family (`send_menu_options` has no caller yet); family Rate (AC-FAM-05); the family page itself; the WhatsApp webhook (needs a provider); the admin screens; the phone screens.

### Spec 011 (part 4): Groceries and Pantry phone screens (AC-GRO-01, 03 to 05, AC-UNA-01, 02, AC-PAN-01 to 04)
Rules (`lib/groceries/view.ts`, 11 new tests; full suite 1041 tests, root and app `tsc` clean): the saved list as the screen shows it (sections in the board's order, "2 of 7 ready", "5 items left to buy", "For 3 people · 21 to 27 Dec", the unavailable item's offer sentence and its "Use tofu" and "Keep paneer" labels) and the Pantry screen (counts, "Checked 17 Dec by Sunita", low and out first, "Add n items to groceries"). Data (`apps/customer/src/grocery-data.ts`): the list is built from the confirmed plan and the Pantry, saved once, then read back. Database `0032` (applied live under the earlier database authorisation): `add_pantry_item_to_list`, because the board has an Add button on every low or out row and only a bulk add existed; the 6-assertion live check passed (a full jar, an unchecked item and another home are refused; adding twice adds once), and the same assertions are appended to `grocery_family.test.sql` for its next full run.
Screens (boards 8 and 68): Groceries (dark progress card, grouped checklist, amber offer box with Use and Keep, "Send list to cook") and Pantry (counts card, All, Low and Out filter, rows with Add, bulk add). Entries: Home shortcuts "Grocery list" and "Pantry", and the bag button on Groceries opens Pantry.
Seen: both screens load in the phone preview; Groceries shows "Confirm your week to see the grocery list" and Pantry shows its empty state, because the test account has no confirmed week and no stock check. The filled-in layouts were NOT compared with the boards yet.
Not done: the tick, unavailable, swap and send flows were not pressed against a real list; there is no visible control for "the shop does not have it" in the board, so it is a long press (and a screen-reader action) until you decide; Home's "2 of 7 ready" card is a plain shortcut with no count; the board's "..." menu on Pantry is not built (no function is defined for it); "Bought by: you" is fixed text (who buys is a "Needs from you" item); a swap still changes only the list, not the plan's meals; the family page, admin Unavailable items screen and WhatsApp send.

### Spec 011 (part 5): the family page (AC-FAM-02 to 04, 06, 07, 09)
A public web page at `/family/<token>` (no sign-in; kept out of search results; no referrer; the token goes to the server in the request body). Rules (`lib/family/view.ts`, 14 new tests with 3 for the new `info` action; full suite 1055 tests, root and app `tsc` and lint clean): Today and This week built from the cut-down meals, "Breakfast · Sunita", the dish or "Menu to be confirmed", status words, "Choose your dinner" with "2 options from the kitchen", what was chosen, the Choose a menu page, "Which meal?" as "Lunch today" and "Dinner yesterday", the four report choices, plain words for every failure, and every switched-off ability left out of the page's data. Database `0033` (applied live under the earlier database authorisation): `family_info` returns the family name and the five switches, with the same link rules and the same answer for every failure, service role only; checked live (a customer is refused, a wrong token fails, name and switches are right, a switched-off owner stops the link); the same assertions are appended to `grocery_family.test.sql` for its next full run.
Screens (boards 03, 04 and 05): Meals (date, family name, Today and This week, cards, "Something not right?" with Report a problem, bottom Meals, Menu and Message bar), Choose a menu (options, Send my choice) and Report a problem (four choices, which meal, message, Add a photo, Send to the kitchen); the dead-link sentence is the spec's exact words.
Seen live on the dev server at phone width with a labelled test home that was deleted afterwards (users, home, plan, meals, link and complaint all removed): the page loaded real meals; a choice was stored once (`family_choices`); a report landed in complaints as `family_link`, `late_or_missed`, normal priority; a wrong link showed the dead-link sentence. Two dev warnings found and fixed (today's date read during preparation; the link read outside a loading boundary).
Not done: Rate (AC-FAM-05) is not shown because it is not built; dish pictures (the design's photos) are a plain plate; the option lines under each dish ("Light and quick") are not stored, so not shown; "Both are checked against your food rules" is left out because nothing sends options yet and the sending step does not yet check them (send_menu_options has no caller and no safety check), so the sentence would not be true; Add a photo only explains it is not available; "message the kitchen" has no server route, so the Message tab follows the report switch only; the large-text and screen-reader pass was not done with a real device; the family's staff-side screens (make, change and turn off a link) are in the admin work.

### Spec 009 (part C): Nutrition (4 tabs) and Meal history (AC-EAT-19 to 23, 26)
Rules (`lib/consumption/nutrition.ts`, 26 tests; full suite 1081 tests, root and app `tsc` and lint clean): last-7-day calories per day with "not logged" instead of zero, average and days on target (inside 5% of the goal, counted among logged days only), average by meal from Ate it and Partly meals only, macros as average grams and a share of calories against the goal share (50/30/20 split from the person's targets) with a plain "Protein is N% under your goal" line, the Nutrients tab, the day score, and Meal history (Eaten, Partly eaten, Skipped, Not logged; "N of M confirmed" or "3 of 4 · 1 not logged"; range summary; the footnote). The newest answer for a meal wins; skipped and unconfirmed meals add nothing; estimated rows stay out of totals.
Score (AC-EAT-22): calories near goal 25, protein 20, macro balance 10, meals confirmed 10. Fibre and key nutrients (20) and sodium (15) have no data, so they are listed as "not scored" and the day is scaled to the 65 points that can be scored, with that said on the screen.
Screens (boards 01, 03, 05, 07 and 11): Nutrition with Calories, Nutrients, Macros and Score; Meal history with Week and Month. Data layer `nutrition-data.ts` reads the signed-in customer's own meals, dish names, `member_meals` and confirmations (row-level security; no migration, no server route, nothing written). Home gets a "Meal history" shortcut. The Screen header gains an optional small `kicker` line above the title (the date range).
Seen in the phone-width web preview with temporary sample data (removed before this entry; none was written to the database): Calories, Macros and Score matched their boards; Meal history matched board 11. Fixed on sight: a doubled date line, the goal line drawn above the bars, a web-only warning from a rotated SVG ring (now an arc path), wrapped score numbers, and today's unserved meals showing as "Not logged" (today is listed only once something is confirmed). The real test account has no confirmed week, so only its empty states were seen with real data.
Not done: Nutrients shows "not available yet" for all five rows, because the verified table lacks sodium, calcium, iron and vitamin C and a confirmation stores only calories and the three macros (AC-EAT-21; Needs from you: the nutrient dataset); the "Suggest changes" cards (Calcium low, Protein under goal) are left out because AI-proposed plan changes are not built and the cards would promise them; the Meal history download button waits for the report (AC-EAT-24); people with several members see a chip row to switch person (not in the board); no real-device screen-reader or large-text pass; the by-person "eats this meal" rule uses `member_meals` and treats a person with none listed as eating all four.

### Customer mock-data test pass and board-by-board check (specs 006, 009, 011)
Mock data: `db/dev/mock_customer_week.sql` (and `mock_customer_week_cleanup.sql`, which undoes it) seeds the test household with a labelled mock cook (Sunita Rao, `zz-mock-cook@t.test`), a running week (17 to 23 Dec, today is day 6), 22 served meals, 16 confirmations (a skipped lunch, a half snack, one whole "not logged" day, one "not logged" dinner), 7 ratings, an active mock subscription with one payment and invoice, five notices, a complaint, a declined cook-change request, a 14-item grocery list (one ready, one unavailable with a proposed swap) and 4 Pantry stock rows. Next week's plan was left unconfirmed so Weekly plan review can still be tried. It only works through the same functions the app uses (`save_grocery_list`, `set_item_state`, `propose_grocery_swap`, `record_stock_check`).
Found by testing with that data, and fixed: (1) the app always loaded the newest plan, so while a week was running and next week's plan waited for review, Home, Today's meals, Groceries and My plan showed nothing or the wrong week; `planContextFrom` now takes `which: "current"` (the running plan) and `planId`, with 3 new tests; (2) a meal key (`3:lunch:...`) belongs to one plan, so Change on a meal now carries its plan id to the screen and to `/api/plan/swaps` (optional, limited to the caller's own open plans); (3) Pantry's bottom button counted items already added; (4) a nested button on Today's meals.
Rebuilt to match the boards exactly: Home (board 00: confirmed-meals headline, calorie arc, Carbs, Fat and Protein rings, Next meal with Accept and Change, cook and Grocery chips, Fasting strip; rules in `lib/consumption/home.ts`, 10 tests; Accept keeps the plan and changes nothing, AC-PLN-12), Today's meals (board 02), Rate your meal (board 13), the pinned "Send list to cook" and "Add items" bars (boards 08 and 68, via a new `footer` on `Screen`), and two-line notices (board 09).
Tried by tapping, with the numbers checked in the database where they change: Home Accept, Change and the Grocery chip; Groceries tick, Use tofu (the swap replaced the item) and Send list to cook; Pantry filters, row Add and Add all; confirming today's lunch Partly then Most of it (confirmed 423 to 704 kcal, 75% of 375); Rating (stored as 4 stars, Just right, Clean kitchen); Notifications and Mark all read; Nutrition Calories and Score; Meal history; My plan.
Checks: full suite 80 files, 1095 tests; root and app `tsc` clean.
Not matching the board yet, by choice or need: Rate's second star row under "Your cook" (spec 009 has tags only, no cook stars; needs a spec and column change); Pantry's "..." menu and Meal history's download icon (what they do is not in the design); fruit is listed under "Vegetables" because the board has three groups; Home's "Today's meals" and other shortcuts moved to the Weekly plan tab and Profile, as in the board; the My plan description line; AI assistant (board 10) and the photo question (board 12) are spec 014, not built; Today's upcoming meals open to Change or Skip when tapped (the board has no Skip, but the function is kept).

### Customer board-by-board pass 2 (specs 004, 006, 010, 012, 013)
Compared with their boards in the phone-width preview and fixed: Weekly plan review (board 4: own page with a back arrow, plan name and dates, meal times, tile, Swap, icons on Skip or pause and Fasting day, pinned Confirm week, no bottom bar; `?plan=` opens a named plan), Pause service (27: bar header, month title with arrows on the right, solid green days, today ring, "Service resumes", pinned button), Profile (17: identity card, body grid, allergy chips, edit button, regrouped menus), Household (32: summary card, person cards with chips, who eats which meal), Person profile (33, new screen `member/[id]` with Edit links and Remove from household; rules in `lib/account/person-profile.ts`, 4 tests), Add a person (34: "Goal", "Stay where they are"), Fasting day (16: bar header, banner, switch), Help (29: pinned button, clock icon), Complaint (30: pinned Submit). Matched with no change: Sign in (20), Sign up (19), Choose a plan (25), Subscription (26) apart from two controls, Privacy and data (31).
Checks: full suite 82 files, 1103 tests; root and app `tsc` clean.
Not matching the board yet: Fasting's "Pick a date" and "Next upcoming date" options and its calendar (the form only has Every week and On festivals); the first onboarding step offers Healthy growth to the account holder and a Female and Male only sex question (board 21 has three goals and four sex options; the form is shared with the web and covered by tests); Subscription's payment-method "Change" and invoice download (need the gateway and invoice details); Profile's Address row (not collected); photos on meal rows (none supplied).
Not yet compared: onboarding steps 2 to 4 (22 to 24), Add a person step 2 (35), the plan variants with a fast day and together (14, 18; the test household has one person), Skip meals (28), the second Rate board (15).

### Customer board-by-board pass 3 (specs 004, 006, 012)
Compared and changed: Onboarding 2 (22: activity as cards), Add a person 2 (35: no Pregnancy or Breastfeeding for a man), Weekly plan fast day and together (14, 18: day tag, banner with Edit, line on each affected meal), and a new Skip meals screen (28, `skip.tsx`: day strip, switches, Save changes; a saved skip cannot be turned back on). Compared, not changed: Onboarding 3 (23), Onboarding 4 (24), second Rate board (15).
Still differs: Onboarding 2 has no "Your work" or "When do you exercise" (not stored); Onboarding 4 has no "Who are we planning for" list or "Create my plan"; Add a person 2 has no cuisines, dislikes, spice or meals eaten at home; the fast-day banner has no "Remove fasting day"; Rate has no cook stars.
Test data: "MOCK Rohan" was added to the live mock household, put on the running mock week with a Monday fast; `db/dev/mock_customer_week_cleanup.sql` removes them. The dishes on that day were not replanned for the fast.

### Customer design gaps, part 1 (specs 004, 012, 013)
Built: Onboarding 4 "Who are we planning for", Add a person and Create my plan (24); Fasting "Pick a date", "Next upcoming date" and calendar (16, AC-ACC-16), which also stops saving from deleting a one-off fast date (tests in `lib/onboarding/form.test.ts` and `values.test.ts`); no "Healthy growth" for an adult on step 1 (21). Not pressed: "Create my plan" (writes a plan). The rest is in `features/015-design-gaps` (below).


### Spec 015 design gaps: work, tastes, sex options, cook stars, fast day, address
Migration `0034_design_gaps.sql` (applied to the live project). Tests: AC-GAP-01 to 03 in `lib/onboarding/form.test.ts`, `values.test.ts`, `form-spec.test.ts`, `lib/domain/targets-sex.test.ts`, `lib/account/person-profile.test.ts`; AC-GAP-04 also in `lib/consumption`; AC-GAP-01 to 07 against the database in `db/tests/design_gaps.test.sql` (run in two parts, 11 and 3 assertions, both rolled back). Screens: work and exercise on onboarding step 2 (22), tastes and meals on Add a person step 2 (35), sex choices (21, 34), cook stars on Rate (15), "Remove fasting day" on the plan (14), Address on Profile (17) and a new `address.tsx` (no board).
Choices to note: for Other and Prefer not to say the calorie minimum is the higher one (1,500 kcal) and pregnancy questions are still offered; removing a fast does not mark meals for a new safety check, because it cannot make a dish unsafe and marking would block them until the plan is regenerated (differs from the wording of AC-GAP-05); the planner does not yet use a person's own cuisines, dislikes, spice, meals at home, work or exercise time; the web onboarding form does not show the new questions.
Seen on screen: onboarding 2, Add a person steps 1 and 2, the plan's fast day, Rate, Address, Household. Not pressed: Save address, Send rating, Remove fasting day (all write to the live data).

### Customer side audit (22 December)
Findings, fixes and open items: `audits/2026-12-22-customer-audit.md`. Migrations 0035 and 0036 applied to the live project. `db/tests/customer_audit.test.sql` passed 10 assertions (rolled back); `admin_oversight.test.sql` was updated for the new complaint rule and not rerun.

### Spec 008 (cook app), screens part 1: boards 36 to 40 and 70
New Expo app `apps/cook`. AC-COOK-05 and 07: `lib/cook/application.test.ts`. The screens check what is typed; sending codes, PIN sign-in, document upload and submitting are not connected and say so. The status screen shows a labelled example.

### Spec 008 (cook app), screens part 2: daily work, boards 41 to 48
AC-COOK-19 and 38: `lib/cook/visit.test.ts`. All eight screens show labelled example data; nothing is read from or written to the database. Hygiene checklist and recipe re-accept are P2 in spec 008: screens only.

### Spec 008 (cook app), screens part 3: meal log, boards 71 to 79
AC-COOK-24, 27, 30 and 33: `lib/cook/log.test.ts`. Example data, held in memory. Not connected: saving, offline outbox and upload (AC-COOK-34, 35), safety re-check (AC-COOK-29), voice notes, AI suggestions and ratings, grocery list.

### Spec 008 (cook app), screens part 4: jobs, pay and account, boards 49 to 59 and 69
Leave date rules: `lib/cook/jobs.test.ts`. All 12 screens show labelled example data; nothing is read from or written to the database. Schedule, availability and leave, earnings, payouts, ratings, notifications and help are not covered by spec 008 acceptance criteria and need spec additions before real data. Accept and decline (`respond_assignment`) is not connected.

## Spec 008, cook app connected to the database

| Criteria | Code | Test |
| --- | --- | --- |
| AC-COOK-01 to 04, 11, 15, 22, 28, 32, 33, 35, 38, 39 | `db/migrations/0037_cook_app.sql`, `0038_cook_stock_check.sql` | `db/tests/cook_app.test.sql` |
| AC-COOK-08 name and PIN sign-in | `lib/auth/cook-sign-in.ts`, `app/api/cook/sign-in/route.ts`, `apps/cook/src/cook-data.ts` | `lib/auth/cook-sign-in.test.ts` |

Not built: offline outbox (AC-COOK-34, 36), safety re-check for dishes other than the planned one (AC-COOK-29: no dish library with
ingredients, so they are saved as "not checked"), applying to join (AC-COOK-05 to 07), voice notes, photos, and the P2 screens.

## Spec 016, cook app: part A (schedule, availability, leave, ratings, help, profile)

| Criteria | Code | Test |
| --- | --- | --- |
| AC-CKR-01 to 06 | `db/migrations/0040_cook_app_rest.sql`, `0041_cook_safety_report_log.sql` | `db/tests/cook_app_rest.test.sql` |
| AC-CKR-01, 03, 04, 06 dates and counts | `lib/cook/schedule.ts` | `lib/cook/schedule.test.ts` |

Differences from the spec: "most homes a day" is not on the Availability board, so it is saved with the application (part D). Pay and
app-problem reports have no family attached, so they are kept in `cook_reports` and not filed in the complaints queue.
Parts B to D are not built.

Spec 009 AC-EAT-11 fix: `db/migrations/0042_rating_reaction_safety_log.sql` puts a reaction written in a rating in the safety log; checked by `db/tests/consumption.test.sql`.

## Spec 016, cook app: part B (earnings, payouts)

| Criteria | Code | Test |
| --- | --- | --- |
| AC-CKR-07, 08 | `db/migrations/0043_cook_pay.sql` | `db/tests/cook_pay.test.sql` |
| AC-CKR-07 amounts and weeks | `lib/cook/pay.ts` | `lib/cook/pay.test.ts` |

A visit is one served meal. The payouts board shows a bank account; the app keeps none. Admins set the rate and record payments with
`set_cook_pay_rate`, `record_cook_payout` and `mark_cook_payout_paid`; no admin screen calls them yet.

## Spec 016, cook app: part C (offline logs, photos, documents)

| Criteria | Code | Test |
| --- | --- | --- |
| AC-CKR-09 | `lib/cook/outbox.ts`, `apps/cook/src/outbox.ts` | `lib/cook/outbox.test.ts` |
| AC-CKR-10 storage rules | `db/migrations/0044_cook_files.sql` | `db/tests/cook_files.test.sql` |

AC-CKR-10 screens: `apps/cook/src/files.ts`, finish visit and documents screens; upload limits in `lib/cook/upload.ts` (`upload.test.ts`). Photos only, no PDFs. Camera not tried on a real phone. AC-CKR-09 is not tried on a real phone.

## Spec 016 part D: dish ideas, voice notes, applying to join

| Criterion | Where | Test |
|---|---|---|
| AC-CKR-11, AC-COOK-29 | `lib/cook/dish-check.ts`, `dish-eaters.ts`, `dish-service.ts`, `app/api/cook/dishes/route.ts`, `apps/cook/src/app/log/dishes.tsx`, `saveLog` in `cook-data.ts`, migration 0045 | `dish-check.test.ts`, `dish-eaters.test.ts`, `dish-service.test.ts`, `log.test.ts`, `db/tests/cook_dishes.test.sql` |
| AC-CKR-12 | `apps/cook/src/app/log/notes.tsx` | none (screen only; tried in the web preview) |
| AC-CKR-13, AC-COOK-05 to 07 | migration 0046, `sign-in.tsx`, `apply/[step].tsx`, `application.tsx`, `lib/cook/application.ts` | `application.test.ts`, `db/tests/cook_applications.test.sql` |

Limits:
- The safety rules of spec 001 do not judge medical conditions, pregnancy or breastfeeding. A home with such a person gets no suggestions beyond the planned dish, and a chosen dish stays "not checked" for that person.
- The check runs in the server route. The database refuses a dish the route found unsafe, but cannot itself judge a dish the route never saw; such a dish is saved as "not checked".
- Phone-code sign-in needs an SMS provider. Until then applying cannot be used, and it has not been tried on a phone.
- An approved applicant is still a customer account: making the cook account is a server step that is not built (AC-COOK-06).
- Migration 0046 also removes the rule that let a person edit their own cook profile directly.

## 017 Admin screens, part A (running the day)
| Criteria | Where it is checked |
|---|---|
| AC-ADS-10 menu and access by role | `lib/admin/screens/day.test.ts`, `db/tests/admin_running_day.test.sql` |
| AC-ADM-22 today's visits and late labels, missed visits and unanswered requests under Needs your attention | `lib/admin/screens/day.test.ts`, `lib/admin/board.test.ts` |
| AC-ADM-28 complaints order | `lib/admin/screens/day.test.ts`, `lib/admin/complaints.test.ts` |
| AC-ADS-02, 03 cook reports and plan review | `db/tests/admin_running_day.test.sql` (PASSED 18, 2026-12-22) |

Migration 0047 is applied. Checked in the browser: Overview, Operations today, Complaints, Safety log and the flagged plans list
render. Not tried in the browser: any save, and the single plan review page (no plan was waiting).
Not shown because nothing stores it or it is not built: complaints "Mine", report export, AI charts, and on Overview the households
chart, safety and AI health, cooks by area and recent activity. Change requests open in part B.

## 017 Admin screens, part B (cooks)
| Criteria | Where it is checked |
|---|---|
| AC-ADS-10 part B pages by role | `lib/admin/screens/day.test.ts` |
| AC-ADS-04, 05 leave and replacement | `db/tests/admin_cook_work.test.sql` |
| AC-ADS-06, 07 pay rate and payouts, super admin only | `db/tests/admin_cook_work.test.sql`, `db/tests/cook_pay.test.sql` (PASSED 16) |
| AC-ADM-05, 06, AC-ADS-08 documents, audit-logged | `db/tests/admin_cook_work.test.sql` (role and audit row) |
| AC-ADS-09 account for an approved applicant | `db/tests/admin_cook_work.test.sql` (database step only) |
| AC-ADM-17 change requests | `db/tests/admin_cook_work.test.sql` |

Migrations 0048 and 0049 are applied; `admin_cook_work.test.sql` PASSED 21 on 2026-12-22. Checked in the browser: Leave and replacement,
Cook payouts, Change requests (all render; no leave or request was waiting), and Cooks and verification. Not tried in the browser: any
save, opening a document (none is uploaded), and making an account from an application (no applicant), so the sign-in address step
has no test. Not stored, so shown as a dash or not built: hours, adjustments, holds, export. The customer app shows a change
request’s status; the reason reaches the customer as a notification only.

## 017 Admin screens, part C (customers, homes, team)

| Criterion | Where it is checked |
|---|---|
| AC-ADS-10 part C pages by role | `lib/admin/screens/day.test.ts` |
| AC-ADM-25 customer list | `db/tests/admin_customers.test.sql`, browser |
| AC-ADM-26, 27, 36 home page, reveal with a reason, hidden again on leaving | `db/tests/admin_customers.test.sql`, browser |
| AC-ADM-37 add and edit a home or member | `db/tests/admin_customers.test.sql` |
| AC-ADM-34, 35 team list and role table | `db/tests/admin_customers.test.sql`, browser |

Migration 0050 is applied; `admin_customers.test.sql` PASSED 21 on 2026-12-22. Checked in the browser: customers, home, edit home, add a
home, family link, delete home, team, unavailable items, and revealing the mock member (one audit row written). Not tried in the browser:
any save, delete, pause, invite or role change, making a family link, and adding a home (which also makes a sign-in account for a new
number). Departures from the design: new members take a name only (no age or health details without consent); plan and start date are not
taken when adding a home; one fasting food type, not one per meal; the list shows open issues and trial end, no health-based flags; the
role table shows the real permissions; no export, WhatsApp sending, QR code, erase or "last opened".

## 018 Admin, part A (cook performance)

| Criterion | Where it is checked |
|---|---|
| AC-ADX-01 who can open it | `lib/admin/screens/day.test.ts`, `db/tests/admin_cook_performance.test.sql` |
| AC-ADX-02 on time, rating, declined | `lib/admin/performance.test.ts`, `db/tests/admin_cook_performance.test.sql` |
| AC-ADX-03 flag | `lib/admin/performance.test.ts` |
| AC-ADX-04 needs attention, warning and tips | `lib/admin/performance.test.ts`, `db/tests/admin_cook_performance.test.sql` |
| AC-ADX-05 hygiene shows a dash | browser |

Migration 0051 is applied; `admin_cook_performance.test.sql` PASSED 13 on 2026-12-22. The page was checked in the browser; no message
was sent from it. A visit is due when its day is past and it was not skipped. A booking for one meal is judged by its own time, one
covering several meals by each meal's usual time. A visit logged without pressing Start is left out; a meal already marked served or eaten with no Start is left out too (fixed in 0053); only one with
none of these counts as missed.
The 15 minute limit is fixed until part C makes it a setting.

## 018 Admin, part B (analytics)

| Criterion | Where it is checked |
|---|---|
| AC-ADX-06 periods, totals, series, areas | `lib/admin/analytics.test.ts`, `db/tests/admin_analytics.test.sql`, browser |
| AC-ADX-07 operations and super admin, totals only | `lib/admin/screens/day.test.ts`, `db/tests/admin_analytics.test.sql` |
| AC-ADX-08 retention dash, reasons not collected | `lib/admin/analytics.test.ts`, browser |

Migrations 0052 and 0053 are applied; `admin_analytics.test.sql` PASSED 10 on 2026-12-22. The "Active households" line shows homes served
at least one meal in each month, because past subscription states are not kept. Areas come from the text on each home and cook. "Open
settings" waits for part C.

## 018 Admin, part C (settings)

| Criterion | Where it is checked |
|---|---|
| AC-ADX-09 areas, pins, capacity, status, cooks counted | `lib/admin/settings.test.ts`, `db/tests/admin_settings.test.sql`, browser |
| AC-ADX-10 prices and trial days | `lib/admin/settings.test.ts`, `db/tests/admin_settings.test.sql`, browser (form only, no price saved) |
| AC-ADX-11 late and no-show limits used by Today and on-time figures | `db/tests/admin_settings.test.sql`, browser |
| AC-ADX-12 to 14 notifications, languages, terms and data requests | `db/tests/admin_settings.test.sql` (counts, requests), browser |
| Super admin only, audit-logged | `lib/admin/screens/day.test.ts`, `db/tests/admin_settings.test.sql` |

Migration 0054 is applied; `admin_settings.test.sql` PASSED 18 on 2026-12-22. Departures from boards 88 to 91: the system's daily, weekly and
monthly plans replace the board's named plans and "meals a week" shows a dash; a "No show after" line is added; notification ticks,
languages and documents show only what exists today.

## 018 Admin, part D (AI configuration)

| Criterion | Where it is checked |
|---|---|
| AC-ADX-15 hard rules cannot be turned off | `db/tests/admin_ai_config.test.sql`, browser |
| AC-ADX-16 stricter-only limits, read by the planner and the apps | `lib/domain/targets.test.ts`, `db/tests/admin_ai_config.test.sql` |
| AC-ADX-17 generation switch refuses on the server | `lib/plan-review/generation.test.ts` |
| AC-ADX-18 versions from recent plans | `db/tests/admin_ai_config.test.sql`, browser |

Migration 0055 is applied; `admin_ai_config.test.sql` PASSED 13 on 2026-12-22. Departures from board 86: "Block medicine and food
conflicts" is shown off and "not built yet" because no such check exists; calories have a female and a male value; repeats are fixed at
none, which is already the strictest; the not-medical-advice note waits for AI answers.

## 019 Medicine and food conflicts, part A (review)

| Criterion | Where it is checked |
|---|---|
| AC-MED-04 "none" words are not medicines (name matching against a list waits for part B) | `lib/domain/medicines.test.ts`, `db/tests/medicine_review.test.sql` |
| AC-MED-06 a listed medicine needs a dietitian | `lib/domain/medicines.test.ts`, `db/tests/medicine_review.test.sql` |
| AC-MED-07 an unknown medicine still gets a plan | `lib/domain/medicines.test.ts`; the review screen already lists each medicine |
| AC-MED-08 a new medicine holds open plans, the cook does not see them, approval releases | `db/tests/medicine_review.test.sql` |
| AC-MED-09 changes to a held plan go back to review | the medical flag set here, with 006's gate (`db/tests/plan_review.test.sql`) |
| AC-MED-10 existing plans are held | `db/tests/medicine_review.test.sql` |

Migration 0056 is applied; `medicine_review.test.sql` PASSED 16 (run with the migration, rolled back) and `customer_audit.test.sql`
PASSED 10 on 2026-12-22. It held no existing plan. A household save now marks a person's meals for a new check only when something other
than their medicines changed. An approval does not give a confirmed week back if anything else about its people changed or a safety
flag is open: a new plan is needed. Part B must count medicines as a health change again. Parts B and C are not built.

## 019 part C, screen text that needs no signed list

| Criterion | Where it is checked |
|---|---|
| AC-MED-21 safety line never claims medicines were checked, and gives the advice | `lib/domain/medicines.test.ts` |
| AC-MED-22 health form note | `lib/domain/medicines.test.ts` |
| AC-MED-23 "not in our list: check by hand" (the other outcomes and marked meals wait for part B) | `lib/domain/medicines.test.ts` |
| AC-MED-24 AI configuration row, off, no control | `components/admin/ai-screen.tsx`, browser |

Browser, 2026-12-22: seen on a MOCK test account: the health form note, the plan held for review with Confirm week disabled, the advice on the weekly plan, and the AI configuration row. Not seen: the safety line of a passed plan and the advice on My plan (the plan is still held). The plan review label "not in our list: check by hand" was seen on the held plan. The board designs have no medicine note or
advice line; the spec adds them.

## Cook view holds meals that are not safe to cook (22 December audit, item 1)

| Criterion | Where it is checked |
|---|---|
| AC-PLN-24 a withdrawn person's meals are not shown to the cook | `db/tests/cook_hold.test.sql` |
| AC-ONB-26 meals changed by a health update on a flagged week are not shown until checked again | `db/tests/cook_hold.test.sql` |

Migration 0059 is applied. On 2026-12-22 `cook_hold.test.sql` PASSED 8, `cook_app.test.sql` PASSED 25 and `cook_dishes.test.sql`
PASSED 6. Not covered: the cook gets no message about a held meal, and nothing checked this in the cook app screens.

## A subscription pause stops cooking (22 December audit, item 5)

| Criterion | Where it is checked |
|---|---|
| AC-SUB-16 pausing stops meals and tells the cook; resuming restarts them | `db/tests/subscription_pause.test.sql` |

Migration 0060 is applied. On 2026-12-22 `subscription_pause.test.sql` PASSED 7. `billing`, `admin_oversight` and `plan_review`
were not rerun. Meals past the 6 pm cut-off are still cooked, although credit days count from the day of the pause.

## AI model planner, part A (spec 020)

| Criteria | Where it is checked |
|---|---|
| AC-MOD-01 to 04 what the model is told, consent | `lib/ai/model/model.test.ts` |
| AC-MOD-06, 12, 14 ungrounded dishes and fallback | `lib/ai/model/model.test.ts` |
| AC-MOD-05, 17 strict JSON request, key not repeated in errors | `lib/ai/model/groq.test.ts` |

Not wired into plan generation. Not built: the consent wording, the switch and limit storage, usage records, dietitian notes, the
test run on made-up households. No real call to Groq has been made.

## AI model planner, part B (spec 020)

| Criteria | Where it is checked |
|---|---|
| AC-MOD-04, 14, 15 AI consent, daily limit, switch off by default | `db/tests/model_planner.test.sql` |
| AC-MOD-10 notes for the dietitian | `lib/ai/model/model.test.ts`, `db/tests/model_planner.test.sql` |

Migration 0061 is applied; `model_planner.test.sql` PASSED 14 on 2026-12-22. The consent wording in `lib/ai/model/consent.ts` is a
draft. No screen shows the consent, the switch or the notes (the design file has none of them), and nothing writes usage or notes
yet because the model is not wired into plan generation.

### Screens for part B

Privacy and data has a "Let AI plan my meals" switch for the whole home, AI configuration has "AI model planning", and the plan
review shows "Notes from AI, not checked" when there are any. Migration 0062 is applied; its cases in `model_planner.test.sql`
PASSED 4 on 2026-12-22. The first two were seen in the browser, not switched. The notes block has not been seen: nothing writes
notes yet.

## AI model planner, part C: connected to plan generation (spec 020)

| Criteria | Where it is checked |
|---|---|
| AC-MOD-04, 12, 15 nothing is sent without a key, the switch and a consent | `lib/plan-review/planner.test.ts` |
| AC-MOD-10, 13, 14 notes, usage and call count | `lib/plan-review/planner.test.ts` |
| AC-MOD-18 every plan with an AI dish waits for approval | `lib/plan-review/planner.test.ts` |

New plans (web and phone) ask `lib/plan-review/planner.ts` who plans. Meal swaps still use the rule-based engine. No real model
call has been made and no plan has been generated with it on the live database. AC-MOD-16 (the run on made-up households) is still
to do and comes before switching it on. The consent wording is now version `ai-draft-2`.

### AC-MOD-16, first trial run (2026-12-22, `lib/ai/model/report.test.ts`), not complete

Groq free tier (8,000 tokens a minute). A full week was refused as too large (13,029 tokens), so the rule-based engine planned.
With short plans, the model's meals were used for diabetes, peanut and dairy allergy, Jain (1 day each), and in part for vegan
(1 day) and fasting (3 days). No meal was blocked by the safety checks. The child household was not sent. Seen: a jaggery mix in a
diabetic plan (that plan is flagged for the dietitian). Still to do: full weeks on a paid tier, and a dietitian reading a sample.

## Typed allergies (spec 021)

| Criteria | Where it is checked |
|---|---|
| AC-ALG-01 to 04, 06, 07, 09 | `db/tests/typed_allergies.test.sql` (PASSED 16 on 2026-12-22) |
| AC-ALG-05, 08 (words carried), 10 | `lib/domain/blocked-ingredient.test.ts` |

Migration 0063 is applied. Migration 0064 is a security fix found by these tests: `is_clinical()` returned NULL for a customer, so
since 0009 a customer could call `admin_map_allergy`. The audit log showed no use of it. The card on Flagged plans was seen in the
browser with a made-up entry, and no real match has been made from the screen. `db/tests/onboarding.test.sql` was edited for the
new row flag and has not been rerun.

## Export and delete (spec 022)

| Criteria | Where it is checked |
|---|---|
| AC-EXP-01 to 04, AC-DEL-01 to 05, 07 to 09, and 06 | `db/tests/export_delete.test.sql` (PASSED 28 on 2026-12-22, made-up homes, rolled back) |

Migration 0065 is applied. Not yet done: no real export or deletion has been run from a screen, and the removal of stored photos
has not been tried against a real file.

## Controls that do what they say (spec 023)

| Criteria | Where it is checked |
|---|---|
| AC-ACP-01 to 03, AC-CHO-01 to 05, AC-NOTE-01, 02, 04, AC-MSG-01 | `db/tests/controls.test.sql` (22 checks passed on 2026-12-22, made-up home, rolled back; the erase check was added after and confirmed on its own) |
| AC-MSG-01 wording | `lib/plan-review/told.test.ts` |
| A closed choice on the family page | `lib/family/family.test.ts` |
| AC-NOTE-03 | unchanged, `avoid` list in `cook_visit` |
| AC-MSG-02 | no test: read from the current plan in `apps/customer/src/truth.ts` |

Migration 0066 is applied. The note was saved, reloaded and cleared on the customer Privacy screen. The admin card was seen with
a made-up meal. Not yet done: no home has a confirmed plan with open meals, so finding dishes, sending them and a family choosing
have not been run from the screens; Accept and the cook visit note have not been tried on a screen. Dish choices are not offered
on plans flagged for a dietitian.

## Cross-app check fixes (2026-12-22)

| What | Where | Test |
|---|---|---|
| Cook cannot write meals directly, read a home or plan before accepting, read the note or staff notes, or keep access after suspension or replacement; home does not see a cook's report; a new fast closes a family choice (specs 008, 013, 023) | `db/migrations/0067_access_rules.sql` | `db/tests/access_rules.test.sql` (18), `db/tests/rls.test.sql` (48) |
| Suspend, replace, leave, cover, dish change, hold, review and closed complaint are announced; cover cook can report; visit time shown; no cooking after paid time once payment is enforced | `db/migrations/0068_handoffs.sql` | `db/tests/handoffs.test.sql` (15) |
| The cook's list message names the items | `db/migrations/0069_list_names.sql` | `db/tests/list_names.test.sql` |
| Underweight adults get no calorie cut and go to dietitian review | `lib/domain/targets.ts` | `lib/domain/targets.test.ts` |
| Security headers; lint clean of errors; a form sent before the page has loaded is accepted | `next.config.ts`, `eslint.config.mjs` | `npm run lint`, `lib/security-headers.test.ts` |

Still open: festival fast dates, child calorie minimums (dietitian), trial lost on an abandoned checkout and renewal (with the gateway), offline cook saving, admin view of homes needing a replacement and of unchecked/leftover entries (no design screen).

| What | Where | Test |
|---|---|---|
| An unfinished checkout keeps the remaining trial days (spec 010) | `db/migrations/0070_trial_checkout.sql` | `db/tests/trial_checkout.test.sql` (5) |
| Under-18s get no automatic calorie cut | `lib/domain/targets.ts` | `lib/domain/targets.test.ts` |
| Festival fasts send the plan to a dietitian | `lib/ai/generate-plan.ts`, `lib/onboarding/to-household-draft.ts` | `generate-plan.test.ts`, `to-household-draft.test.ts` |
| Cook meal photos only when the home allows them | `db/migrations/0071_meal_photo_consent.sql`, `apps/cook/src/files.ts` | `db/tests/cook_files.test.sql` |
| "Homes needing a new cook" on the admin dashboard | `db/migrations/0072_homes_needing_cook.sql`, `app/admin/(screens)/[screen]/page.tsx` | `db/tests/handoffs.test.sql` (17) |

## Spec 024: cook app without a network

| Criteria | Code | Test |
| --- | --- | --- |
| AC-OFF-01 to 03 | `lib/cook/offline.ts`, `apps/cook/src/saved-day.ts`, `cook-data.ts`, `app/index.tsx` | `lib/cook/offline.test.ts`; tried in the web preview with requests blocked |
| AC-OFF-04 | `apps/cook/src/outbox.ts`, visit, finish and review screens | `offline.test.ts`, `outbox.test.ts` |
| AC-OFF-05 | `db/migrations/0073_offline_start.sql` | `db/tests/cook_offline.test.sql` (7) |
| AC-OFF-06 | `apps/cook/src/components.tsx` (`Page offline`) | compared with the design's offline board |

Not tried on a real phone, including closing and reopening with no signal.

## Hand-offs closed after spec 024

| Criteria | Code | Test |
| --- | --- | --- |
| AC-ACC-10, AC-ADM-17 | `db/migrations/0074_change_and_approval.sql`: an approved change marks the home for a new cook | `db/tests/change_and_approval.test.sql` (5) |
| AC-COOK-06 | No change: the account is made by `promote_cook_applicant`; `0075` undoes the part of `0074` that did it on approval | same file, and `admin_cook_work.test.sql` (21) |
| Visit "Contact via support" | `apps/cook/src/app/visit/[id].tsx` opens `help.tsx` with the home chosen | not tried in the app |

## Spec 025 admin visit notes, and database tests on a local copy

| Criteria | Code | Test |
| --- | --- | --- |
| AC-VN-01 to 06 | `db/migrations/0077_admin_visit_notes.sql`, `components/admin/visit-notes-screen.tsx`, `/admin/visit-notes` | `db/tests/admin_visit_notes.test.sql` (7), `components/admin/screens.test.tsx`, `lib/admin/screens/day.test.ts` |
| AC-AUTH-27, AC-PAN-02 | `db/migrations/0076_active_only_and_stock_time.sql` | `db/tests/auth.test.sql`, `db/tests/grocery_family.test.sql` |
| All database tests | `db/tools/run_tests.sh` builds a throwaway Postgres from the migrations (`db/tools/supabase_shim.sql` stands in for Supabase) | 47 of 47 files |

## Spec 026 safety and security fixes

| Criteria | Code | Test |
| --- | --- | --- |
| AC-SF-01, 02 | `db/migrations/0078_pin_same_answer.sql`, `apps/cook/src/cook-data.ts` | `db/tests/auth.test.sql` |
| AC-SF-03 | `lib/onboarding/allergens.ts` (`allergiesInText`), `to-household-draft.ts`, `lib/plan-review/from-rows.ts`, `lib/cook/dish-eaters.ts` | `lib/onboarding/to-household-draft.test.ts`, `db/tests/home_dislikes.test.sql` (migration 0096), `lib/onboarding/allergens.test.ts` and `db/tests/written_allergies.test.sql` (migration 0097: the cook's and admin's avoid list) |
| AC-SF-04 | `lib/domain/safety.ts` | `lib/domain/safety.test.ts` |
| AC-SF-05 | `lib/ai/generate-plan.ts` | `lib/ai/generate-plan.test.ts` |
| AC-SF-06 | `db/migrations/0079_hold_on_health_change.sql`, `0081_admin_edit_keeps_check.sql` | `db/tests/health_hold.test.sql` (10) |
| AC-SF-07 | `db/migrations/0080_review_amounts.sql`, `app/admin/(screens)/plans/[id]/page.tsx` | `db/tests/admin_running_day.test.sql` |

The amounts in AC-SF-04 and the shares in AC-SF-05 need a dietitian's sign-off.

## Spec 027 remaining safety and security items

| Criteria | Code | Test |
| --- | --- | --- |
| AC-SF2-01 | `lib/domain/targets.ts` | `lib/domain/targets.test.ts` |
| AC-SF2-02 | `lib/ai/model/grounding.ts` | `lib/ai/model/model.test.ts` |
| AC-SF2-03 | `db/migrations/0082_health_changes_hold.sql`, `lib/plan-review/generation.ts`, `generate-live.ts` | `db/tests/health_changes.test.sql`, `lib/plan-review/generation.test.ts` |
| AC-SF2-04, 06 | `db/migrations/0082_health_changes_hold.sql` | `db/tests/health_changes.test.sql` (9) |
| AC-SF2-05 | `lib/cook/dish-check.ts` | `lib/cook/dish-check.test.ts` |
| AC-SF2-07 | `db/migrations/0083_cook_trusted_phone.sql`, `lib/auth/cook-sign-in.ts`, `app/api/cook/sign-in/route.ts`, `apps/cook/src/cook-data.ts` | `db/tests/cook_phone.test.sql` (7), `lib/auth/cook-sign-in.test.ts` |

All database tests: 50 of 50 files.

## Spec 028 admin sign-in

| Criteria | Code | Test |
| --- | --- | --- |
| AC-ASI-01 to 05 | `lib/auth/staff-sign-in.ts`, `app/admin/sign-in/` | `lib/auth/staff-sign-in.test.ts`, `db/tests/staff_sign_in.test.sql` |
| AC-ASI-15 | `passwordSignIn` in `lib/auth/staff-sign-in.ts`, `app/admin/sign-in/` | `lib/auth/staff-sign-in.test.ts` |
| AC-ASI-06, 12 | `db/migrations/0084_staff_sign_in.sql` | `db/tests/staff_sign_in.test.sql` (14) |
| AC-ASI-07, 10, 11 | `lib/auth/current-user.ts`, `proxy.ts`, `components/admin/shell.tsx` | `lib/auth/staff-sign-in.test.ts` |
| AC-ASI-08 | `db/migrations/0085_staff_need_the_code.sql` (applied live after the first staff sign-in) | `db/tests/staff_sign_in.test.sql` |
| AC-ASI-09 | `resetAuthenticator` in `customer-actions.ts`, `team-screens.tsx` | `db/tests/staff_sign_in.test.sql` |
| AC-ASI-13 | `specs/features/028-admin-sign-in/first-super-admin.md` | by hand |

AC-ASI-01, 07 and 10 are checked by hand.

## Spec 029: re-check held meals

| Criteria | Code | Test |
|---|---|---|
| AC-RCK-01, 06 | `apps/customer/src/home-data.ts`, `app/api/plan/recheck/route.ts`, `app/admin/(screens)/customer-actions.ts` | on screen |
| AC-RCK-02..04, 11 | `lib/plan-review/recheck.ts`, `recheck-live.ts` | `lib/plan-review/recheck.test.ts` |
| AC-RCK-05, 07, 10 | `db/migrations/0091_recheck_held_meals.sql` | `db/tests/recheck_held.test.sql` (8) |
| AC-RCK-08 | `lib/plan-review/screen-view.ts`, `apps/customer/src/app/(app)/index.tsx` | on screen |
| AC-RCK-09 | `db/migrations/0091_recheck_held_meals.sql`, `app/admin/(screens)/[screen]/page.tsx` | on screen |

## Pre-launch audit, 23 December 2026

| Fix | Code | Test |
|---|---|---|
| Kidney conditions get no raised protein target; portions keep each ingredient inside its limit | `lib/domain/targets.ts`, `safety.ts`, `lib/ai/generate-plan.ts`, `lib/plan-review/swap.ts`, `lib/admin/recommend.ts` | `targets.test.ts`, `safety.test.ts` |
| Typed health text is not sent to the model (AC-MOD-03) | `lib/ai/model/request.ts` | `model.test.ts` |
| A week can be filled for every diet with common allergies | `lib/ai/rule-based/dishes.ts` (needs a dietitian's review) | `coverage.test.ts` |
| Rate limits keyed on the host's address; limits on cook sign-in, code checks and signed-in routes | `lib/auth/client-address.ts`, `token-customer.ts`, `app/api` | `client-address.test.ts` |
| Ended cooks, home row, planner notes, cook profile insert, safety queue flooding | `db/migrations/0093_access_hardening.sql` | `db/tests/access_hardening.test.sql` |

## Spec 030: AI dietitian

`specs/features/030-ai-dietitian/spec.md`

| Criteria | Code | Test |
|---|---|---|
| AC-DIE-01..03, 10 | `lib/ai/model/tools.ts` | `tools.test.ts` |
| AC-DIE-04, 05, 08, 11, 12 | `lib/ai/model/engine.ts`, `groq.ts`, `db/migrations/0094_diet_answers.sql` | `model.test.ts`, `groq.test.ts`, `diet_answers.test.sql` |
| AC-DIE-06, 07, 09 | `lib/ai/questions.ts`, `lib/plan-review/planner.ts`, `generation.ts`, `apps/customer/src/app/(app)/diet-questions.tsx` | `questions.test.ts`, `planner.test.ts`, `diet_answers.test.sql` |
| AC-DIE-13 | `lib/plan-review/screen-view.ts`, `apps/customer/src/app/(app)/plan.tsx` | `screen-view.test.ts`, on screen |

## Cook stock list and sending the grocery list (2026-12-23)

| What | Where | Checked by |
|---|---|---|
| Sending again within 5 minutes says so, not "could not save" | `apps/customer/src/grocery-data.ts` | tried in the customer preview |
| Every send reaches the cook, even with an unread notice of the same words; items marked "Refilled" or "Bought new" | `db/migrations/0095_cook_stock_list.sql` | `db/tests/list_names.test.sql` |
| Cook: unread dot, Stock list on Today, Visit details and Ingredients; stock can be marked on Ingredients | `apps/cook/src/app/` | type check, cook preview |
| Out of date or no longer relevant diet answers are asked again (spec 030) | `lib/ai/questions.ts` | `lib/ai/questions.test.ts` |
| Customer: red dot on the bell while a cook or admin notice is unread, refreshed every 30 seconds | `apps/customer/src/bell.tsx` | type check, customer preview |
| Start preparing is locked until the allergy note is accepted and the hygiene checklist is complete (AC-COOK-22) | `lib/cook/visit.ts`, `apps/cook/src/app/visit/[id].tsx` | `lib/cook/visit.test.ts` |
| A customer can undo a skip until the cut-off (AC-PLN-15) | `lib/plan-review/skip-pause.ts`, `db/migrations/0098_undo_skip.sql` | `lib/plan-review/skip-pause.test.ts`, `db/tests/undo_skip.test.sql` |
| Children have their own calorie minimum by age and sex (AC-TGT-06) | `lib/domain/targets.ts` | `lib/domain/targets.test.ts` |
| No dish ideas and no cleared dish for a home with a child (AC-CKR-11, AC-GATE-02) | `lib/cook/dish-eaters.ts`, `app/api/cook/dishes/route.ts` | `lib/cook/dish-eaters.test.ts` |
| AC-AI-30 no automatic plan under age 2 | `lib/ai/inputs.ts`, `lib/onboarding/household-view.ts` | `lib/ai/inputs.test.ts`, `lib/ai/generate-plan.test.ts`, `lib/onboarding/household-view.test.ts` |
| AC-ONB-37 a child under 2 may weigh less than 10 kg | `lib/onboarding/steps.ts`, `components/admin/customer-screens.tsx`, `db/migrations/0099_baby_weights.sql` | `lib/onboarding/steps.test.ts`, `db/tests/baby_weight.test.sql` |
| AC-ONB-38 a child needs a date of birth | `lib/onboarding/submit.ts`, `lib/onboarding/service.ts`, `lib/onboarding/form.ts`, `lib/onboarding/form-spec.ts` | `lib/onboarding/submit.test.ts`, `lib/onboarding/form.test.ts`, `lib/onboarding/person-flow.test.ts`, `components/onboarding/screens.test.tsx` |
| AC-ONB-39 a child with only an age is marked | `lib/onboarding/household-view.ts`, `lib/account/person-profile.ts`, `apps/customer/src/app/(app)/household.tsx`, `apps/customer/src/app/(app)/member/[id].tsx` | `lib/onboarding/household-view.test.ts`, `lib/account/person-profile.test.ts`, `components/onboarding/screens.test.tsx` |
| AC-ONB-40 staff need a child's date of birth | `components/admin/customer-screens.tsx`, `db/migrations/0100_admin_child_birth_date.sql` | `components/admin/screens.test.tsx`, `db/tests/admin_birth_date.test.sql` |
| AC-ADM-23 held meals and weeks under review on the schedule | `db/migrations/0101_schedule_past_and_held.sql`, `lib/admin/board.ts`, `lib/admin/screens/day.ts`, `views.ts` | `db/tests/admin_schedule_truth.test.sql`, `lib/admin/board.test.ts`, `lib/admin/screens/day.test.ts`, `views.test.ts` |
| AC-ADM-38 meals of a deleted home cannot be put back | `db/migrations/0098_undo_skip.sql` | `db/tests/admin_homes.test.sql` |
| AC-ADM-38 a deleted home does not wait for a cook, cannot be given one and is marked "Deleted" | `db/migrations/0102_deleted_homes.sql`, `lib/admin/customer-status.ts`, `lib/admin/screens/port.ts` | `db/tests/deleted_homes.test.sql`, `lib/admin/customer-status.test.ts` |
| AC-COOK-02 a written allergy never shows a condition to the cook | `db/migrations/0097_written_allergies_for_the_cook.sql` | `db/tests/written_allergies.test.sql` |
| AC-ONB-37, 38 a saved child under 10 kg, or with only an age, can still be changed | `lib/onboarding/steps.ts`, `submit.ts` (`fasting`), `person-flow.ts`, `apps/customer/src/app/(app)/fasting.tsx` | `lib/onboarding/steps.test.ts`, `submit.test.ts`, `person-flow.test.ts` |
| Spec 012 the website is for staff only; the customer web pages were removed | `lib/auth/current-user.ts` (`requireStaff`) | `lib/auth/current-user.test.ts` |
| AC-NAT-08 swaps are offered for a meal three or more people share (the old key limit refused them) | `app/api/plan/swaps/route.ts` | `lib/plan-review/swaps-route.test.ts` |
| AC-PLN-20, 22 an approved plan can be confirmed in the app; the note stays private | `db/migrations/0103_plan_check_result.sql`, `lib/plan-review/supabase-port.ts`, `confirm.ts` | `db/tests/plan_check_result.test.sql`, `lib/plan-review/supabase-port.test.ts`, `screen-view.test.ts` |
| AC-PLN-43 a plan that can no longer be confirmed is replaced by a new one | `db/migrations/0104_replace_outdated_plan.sql`, `lib/plan-review/open-plan.ts`, `confirm.ts` (`isOutdated`), `swap.ts`, `apps/customer/src/app/(app)/plan.tsx` | `db/tests/replace_outdated_plan.test.sql`, `lib/plan-review/open-plan.test.ts`, `plan-actions.test.ts`, `screen-view.test.ts` |
| AC-PLN-44 opening a plan stays fast as homes are added | `db/migrations/0105_launch_fixes.sql` | `db/tests/launch_fixes.test.sql`, `rls.test.sql` |
| AC-ADM-39 staff see which home got no plan | `db/migrations/0105_launch_fixes.sql` (`admin_queue`, `admin_safety`), `lib/admin/screens/day.ts` (`noPlanNeed`), `app/admin/(screens)/[screen]/page.tsx` | `db/tests/launch_fixes.test.sql`, `lib/admin/screens/day.test.ts` |
| AC-ADM-14 one cook is not booked twice at the same moment, and a paused home keeps its cook's hour | `db/migrations/0105_launch_fixes.sql`, `lib/admin/types.ts` (`BOOKED`), `overlap.ts`, `assignment.ts`, `screens/views.ts`, `screens/port.ts` (`refusal`, `clashReason`), `app/admin/(screens)/actions.ts`, `day-actions.ts` | `db/tests/launch_fixes.test.sql`, `lib/admin/assignment.test.ts`, `screens/actions.test.ts`, `schedule.test.ts`, `screens/views.test.ts` |
| AC-SUB-16, 18 a family can resume after their cook has left, and cancelling while paused frees the cook | `db/migrations/0105_launch_fixes.sql` (`release_paused_cooks`, `subscription_pause_meals`) | `db/tests/launch_fixes.test.sql` |
| AC-SUB-18 a cancelled home keeps its cook to the last paid day | `db/migrations/0105_launch_fixes.sql` (`meals_paid`) | `db/tests/launch_fixes.test.sql` |
| AC-ADM-13 filling some days leaves the home's other days waiting | `db/migrations/0105_launch_fixes.sql` (`assign_home`) | `db/tests/launch_fixes.test.sql` |
| AC-SUB-06, 11, 20 finished trials, unpaid checkouts and plans not renewed end every day, and trials are reminded | `db/migrations/0106_daily_billing.sql` (`daily_billing`) | `db/tests/daily_billing.test.sql`, `billing.test.sql` |
| AC-SUB-11, 13 a payment is accepted with Supabase's block on updates without a where | `db/migrations/0107_invoice_number.sql` (`next_invoice_number`) | `db/tests/safe_update.test.sql` |
| AC-SUB-12 a new payment page closes the older one, and none opens while a payment is on its way | `lib/billing/checkout.ts`, `closePaymentPage` in `lib/billing/gateway.ts`, `db/migrations/0108_payment_pages.sql` | `lib/billing/checkout.test.ts`, `db/tests/payment_pages.test.sql` |
| AC-SUB-25 to 28 a family renews a paid plan before it ends, and is reminded | `db/migrations/0109_renewals.sql`, `lib/billing/renewal.ts`, `app/api/billing/checkout/route.ts`, `apps/customer/src/app/(app)/subscription.tsx` | `db/tests/renewals.test.sql`, `lib/billing/renewal.test.ts`, `lib/billing/checkout.test.ts` |
| AC-SUB-16 to 20, 25 cancelling closes the payment page, and pausing, resuming, confirming a week and changing the plan fit with renewing | `db/migrations/0126_renewal_fixes.sql`, `lib/billing/home-page.ts`, `app/api/billing/close-page/route.ts`, `app/admin/(screens)/customer-actions.ts`, `apps/customer/src/api.ts`, `apps/customer/src/app/(app)/subscription.tsx` | `db/tests/renewal_fixes.test.sql`, `lib/billing/close-page.test.ts` |
| AC-SUB-19 a trial that is over cannot confirm a week | `db/migrations/0105_launch_fixes.sql` (`require_service`) | `db/tests/launch_fixes.test.sql` |
| A confirmed week leads to the next one: a button on the week, a card on Home, a notice the day before it ends; staff see the customer's ticket number | `lib/plan-review/next-week.ts`, `db/migrations/0127_before_launch.sql` (`remind_next_week`, `admin_queue`) | `lib/plan-review/next-week.test.ts`, `db/tests/before_launch.test.sql` |
| AC-RLS-02, 05, 09, AC-ADM-14, 20, AC-GRO-03, AC-UNA-03, AC-DEL-05 the last gaps before launch: no direct writes, cover days count, the list follows the week, the photo is erased | `db/migrations/0127_before_launch.sql`, `app/admin/(screens)/day-actions.ts` | `db/tests/before_launch.test.sql`, `rls.test.sql`, `grocery_family.test.sql` |
| AC-SF2-07 a cook's own phone is not shut out when strangers fill the shared sign-in limit | `app/api/cook/sign-in/route.ts`, `lib/auth/cook-sign-in.ts` | `lib/auth/cook-sign-in.test.ts` |
| AC-ADX-02, 06, AC-ADM-11 staff see the stars given to the cook, and that a home is on its free trial | `db/migrations/0128_cook_rating_and_trial_name.sql`, `lib/admin/screens/views.ts` | `db/tests/cook_rating_and_trial_name.test.sql`, `lib/admin/screens/views.test.ts` |
| AC-PLN-45, 46 meal suggestions and the date on Home | `lib/plan-review/suggest.ts`, `apps/customer/src/meal-suggest.tsx`, `apps/customer/src/app/(app)/index.tsx` | `lib/plan-review/suggest.test.ts`, `swap-offers.test.ts`, browser |
| AC-PLN-47 old dish ideas are cleared | `db/migrations/0129_dietitian_and_tidy.sql` | `db/tests/dietitian_and_tidy.test.sql` |
| AC-PLN-48 a new name, new body figures | `db/migrations/0129_dietitian_and_tidy.sql`, `lib/plan-review/plan.ts`, `apps/customer/src/app/(app)/my-plan.tsx` | `db/tests/dietitian_and_tidy.test.sql`, `lib/plan-review/confirm.test.ts`, browser |
| AC-PLN-49 a plan is judged against the meals the home asked for | `lib/domain/slot-share.ts`, `lib/admin/recommend.ts`, `lib/plan-review/views.ts` | `recommend.test.ts`, `views.test.ts` |
| AC-AI-31, 32, 33 varied protein foods, dishes that suit each eater, cooked sprouts | `lib/domain/suits.ts`, `lib/ai/rule-based/engine.ts`, `dishes.ts`, `lib/domain/safety.ts`, `lib/ai/generate-plan.ts`, `lib/plan-review/swap.ts` | `lib/ai/rule-based/suits.test.ts`, `lib/plan-review/protein.test.ts` |
| AC-AI-34, 35 the same rules for the AI model's dishes, one reminder after a reply in words | `lib/ai/model/engine.ts`, `request.ts`, `tools.ts` | `lib/ai/model/model.test.ts`, `tools.test.ts` |
| AC-PLN-50 the reviewer is told which dishes to look at first | `lib/admin/recommend.ts` | `lib/admin/recommend.test.ts`, browser |
| AC-ACC-02 each section's Edit opens its own step | `apps/customer/src/app/(app)/profile.tsx`, `member/[id].tsx` | browser |
| AC-SUB-04 "Choose a plan" on Home and Profile until there is one | `lib/billing/access.ts`, `apps/customer/src/plan-offer.ts`, `home-data.ts`, `index.tsx`, `profile.tsx` | `lib/billing/billing.test.ts`, browser |
| AC-ADM-40, AC-ADX-19 a home is named after its holder and gets its area from the address | `db/migrations/0129_dietitian_and_tidy.sql` | `db/tests/dietitian_and_tidy.test.sql`, browser |
| AC-ADM-41 a reason for "Save anyway", no Assign on past days | `components/admin/action-form.tsx`, `schedule-screen.tsx`, `lib/admin/screens/views.ts` | `views.test.ts`, browser |
| AC-AI-29, 30 filling dishes for every home, milk and fruit plates only on a fast | `lib/ai/rule-based/dishes.ts`, `engine.ts`, `lib/cook/dish-check.ts` | `rule-based.test.ts`, `lib/plan-review/family-swaps.test.ts` |
| AC-PLN-51 a dish can be swapped until the cook's visit starts | `db/migrations/0130_same_day_swaps_and_stock_message.sql`, `lib/plan-review/swap.ts`, `screen-view.ts`, `supabase-port.ts` | `db/tests/same_day_swaps.test.sql`, `swap.test.ts`, `screen-view.test.ts`, `supabase-port.test.ts` |
| AC-COOK-41 the family hears what ran low | `db/migrations/0130_same_day_swaps_and_stock_message.sql` | `db/tests/same_day_swaps.test.sql` |

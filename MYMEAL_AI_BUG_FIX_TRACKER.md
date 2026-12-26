# MyMeal AI: bug fix tracker

> **On the `dev` branch the database updates have new numbers**, because `new-fixes` already used 0107 to 0109. In this file, 0107 to 0109 are now
> 0110 to 0112, and 0111 to 0123 are now 0113 to 0125. The renewal in 0110 (MYAI-005) was left out: `0109_renewals.sql` does that job.

One issue was handled at a time: failing test, smallest fix, targeted test, then the wider checks. Nothing was pushed or merged.

| ID | Severity | Issue | Status | What changed | Files | Proof |
|---|---|---|---|---|---|---|
| MYAI-001 | P1 | A dish the cook types is never checked for allergies | Fixed | The server and the phone both check typed dishes; a dish that could not be checked and names a risk is blocked | 0107, lib/cook/dish-check.ts, dish-words.ts, dish-service.ts, log.ts, cook log screens | Unit and SQL tests + browser retest signed in and signed out |
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed | Every cook function now needs an approved cook | 0108 | cook_not_approved_access + browser retest: rejected cook gets Not allowed on 3 screens |
| MYAI-003 | P1 | AI dish text can name prawns or crab in a fish dish | Fixed | Shellfish words in dish text are checked against the ingredients | lib/ai/model/grounding.ts | Unit test. The live AI model was not available |
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed | Once a medical week has started, the customer can no longer change it, so it is not sent back to review and cooking continues | 0109 | started_medical_week: SQL test, failed before and passes after |
| MYAI-005 | P1 | A paid plan cannot be renewed, and nothing ends old plans | Fixed | An active plan can be renewed. Old plans are ended by the daily job added separately in 0106 | 0110, lib/billing/lifecycle.ts, subscription.tsx | renewal_and_pause; the Renew button shows. Payment itself stops at "Payments are not set up yet" |
| MYAI-006 | P2 | Pause credit is wrong around the 6 pm cut-off | Fixed | Credit counts from the first stopped day to the first cooked day | 0111 | renewal_and_pause: SQL test, failed before and passes after; pause and resume clicked in the browser |
| MYAI-007 | P2 | A suspended cook keeps cover days, so those meals have no cook | Fixed | Suspending a cook frees their cover days | 0112 | cook_stops_cover_days: SQL test, failed before and passes after |
| MYAI-008 | P2 | Turning a cook off does not flag or tell their homes | Fixed | Turning a cook off flags the homes and tells them | 0112 | cook_stops_cover_days + browser retest |
| MYAI-009 | P2 | An allergy saved straight to the table does not hold confirmed meals | Fixed | Direct writes of an allergy or diet hold the week too | 0113 | allergy_direct_write_holds: SQL test, failed before and passes after |
| MYAI-010 | P2 | Stopping an assignment that has not started fails | Fixed | A future assignment can be stopped | 0114 | stop_future_assignment: SQL test, failed before and passes after |
| MYAI-011 | P2 | A quality reviewer can write a dietitian decision directly | Fixed in part | Nobody writes a decision into the table any more; the review function checks the role and logs it. The AI quality role may still review through it, and its label now says so. Whether it should is an owner decision | 0127 | before_launch and rls: SQL tests |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part | A staff pause now gives credit. Whether a customer may undo it is an owner decision | 0115 | staff_pause_credit: SQL test, failed before and passes after |
| MYAI-013 | P2 | Removing the only person eating a meal leaves the meal to be cooked | Fixed | A meal with nobody left to eat it is skipped and the cook is told | 0116 | meal_with_nobody: SQL test, failed before and passes after |
| MYAI-014 | P2 | Two overlapping weeks can both be confirmed | Fixed | Two confirmed dishes for the same meal and day are refused | 0117, lib/plan-review | overlapping_weeks and unit test |
| MYAI-015 | P2 | Two sign-ups at once create two homes | Fixed | The second sign-up now waits for the first and reuses its home | 0118 | Two real connections at once: both succeed, 1 home |
| MYAI-016 | P2 | Common Hindi allergy words are not understood, and the customer is told the wrong thing | Fixed | Common Hindi words understood; an unknown word gives a clear waiting message and a notice when staff have matched it | 0120, 0121, lib/onboarding, lib/plan-review | typed_allergy_words and unit tests + browser retest of the whole path |
| MYAI-017 | P2 | After a cook's session ends, saved work never uploads and the reason is wrong | Fixed | The app renews the sign-in once, then says plainly that it ended | apps/cook cook-data.ts, outbox.ts | Browser retest |
| MYAI-018 | P2 | Nobody can see that cooking has started | Fixed | "Being cooked" shows in Customer and Admin | 0122, lib/admin, index.tsx, today.tsx | day_shows_cooking_and_address, unit test + browser retest |
| MYAI-019 | P2 | A cook can be assigned to a home with no address | Fixed | The assign page warns when a home has no address | 0122, assign-screen.tsx | day_shows_cooking_and_address + browser retest |
| MYAI-020 | P2 | Operations staff can change verification flags directly in the table | Fixed | Direct writes are closed; the cook page can save only area, travel areas and special dishes | 0127, actions.ts | before_launch: SQL test |
| MYAI-021 | P2 | Ingredient changes to a recipe already in use are not rechecked | Fixed | Confirmed meals are held for a recheck when their recipe changes | 0119 | recipe_change_holds: SQL test, failed before and passes after |
| MYAI-022 | P2 | The standard planner ignores disliked foods | Fixed | The planner avoids disliked foods when another safe dish exists | lib/ai/rule-based/engine.ts, lib/onboarding | Unit test + browser retest |
| MYAI-023 | P2 | Admin pages scroll sideways on a phone | Fixed | On a phone the menu sits above the page and wide tables scroll inside themselves. The first fix was not enough; the final sweep showed it | components/admin/admin.css | Sweep: 22 pages too wide before, 0 of 25 after |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed | Chosen state added to options, progress bars named, weak colours darkened | About 32 screen and theme files | axe (WCAG A and AA): 0 faults on 73 screens. Not tried on real phones |
| MYAI-025 | P2 | CI does not run the database tests, a build, app lint or a dependency check | Added, not proven | CI now runs the database tests, a build and a dependency check. The phone apps' lint is still missing | .github/workflows/ci.yml | The same commands pass here; GitHub runs them only after a push |
| MYAI-026 | P2 | High-severity advisories in the phone apps' dependencies | Fixed | Patched css-select 7 and minimatch 11 are forced under react-native-svg and @expo/fingerprint with npm overrides. react-native-svg stays at the version Expo 58 asks for: its newest release still uses the old css-select. Remove the overrides once those packages update | apps/customer/package.json, apps/cook/package.json | npm audit 0 in both apps; types, unit tests, expo-doctor and Android, iPhone and web exports pass; not run on a real phone |
| MYAI-027 | P2 | There is no screen to create a dietitian account | Fixed | Staff invite a dietitian from the team page; they review plans and see nothing else | 0129, lib/admin/team.ts, team page | DB test + browser: invited, joined, approved a plan |
| MYAI-028 | P2 | Ingredient nutrition and medical limits are marked as sample data | Open | A dietitian must supply and sign off real values. Do not sell medical plans before that |  |  |
| MYAI-029 | P3 | An approved cook is not told | Fixed | The cook gets a notice | 0121 | cook_approval_notices |
| MYAI-030 | P3 | Three identical "will be cooking for you" messages | Fixed | One message per cook and home | 0121 | cook_approval_notices + browser retest: exactly 1 |
| MYAI-031 | P3 | Kitchen list shows raw values twice | Fixed | Kitchen items show once, in plain words | lib/onboarding/from-rows.ts | Unit test |
| MYAI-032 | P3 | Rejected cook's timeline says documents wait for the application | Fixed | The timeline shows the real state | lib/cook/application.ts | Unit test |
| MYAI-033 | P3 | A missing profile photo causes a failed request on every visit | Fixed | The app looks for the photo first | apps/customer avatar.tsx | Sweep: no failed requests |
| MYAI-034 | P3 | The approve page says a cook can be assigned before their account is made | Fixed | The text now says to create the account first | verification-screen.tsx | Browser retest |
| MYAI-035 | P3 | The customer sees the planned dish, not what was cooked | Fixed | Today, Rate and Meal history name the dish the cook logged | lib/consumption/confirm.ts, consumption-data.ts, nutrition-data.ts | Unit test + browser |
| MYAI-036 | P2 | Rice marked as finished is never saved | Fixed | Everyday names match: Rice, Curd, Atta | 0123 | stock_by_kitchen_name: SQL test, failed before and passes after. The screen was not clicked again after the fix |
| MYAI-037 | P2 | A meal left without a cook from tomorrow is hidden until the day comes | Fixed | Open meals that begin later are listed and can be assigned | lib/admin/screens/views.ts, assign page.tsx, assignments-screen.tsx | Unit test + browser retest |
| MYAI-038 | P3 | Overview can say "3 of 1 approved" cooks on shift | Fixed | Both numbers now count the same cooks | app/admin [screen]/page.tsx | Browser: "1 of 1 approved" |
| MYAI-039 | P2 | Changing only a name marks a confirmed plan as out of date | Fixed | A name is no longer a health change | 0129 | DB test + browser |
| MYAI-040 | P2 | A new customer is never offered the trial or a paid plan | Fixed | "Choose a plan" is back on Home and Profile until there is one | lib/billing/access.ts, plan-offer.ts, Home, Profile | Unit test + browser |
| MYAI-041 | P2 | Every home that signs up is called "My home", so staff can pick the wrong one | Fixed | An unnamed home takes the account holder's name | 0129 | DB test + browser |
| MYAI-042 | P2 | A lunch and dinner plan is judged against a whole day, so its review always says "Needs changes" | Fixed | Compared with the share of the day those meals carry | lib/domain/slot-share.ts, recommend.ts, views.ts | Unit tests |
| MYAI-043 | P3 | Dish offers and unused recipes are kept for ever | Fixed | Cleared by the daily job | 0129 | DB test |
| MYAI-044 | P3 | Homes show "No area given" though the address names the area | Fixed | Read from the address | 0129 | DB test + browser |
| MYAI-045 | P3 | "Save anyway" does nothing when the reason is blank | Fixed | It asks for the reason | action-form.tsx | Browser |
| MYAI-046 | P3 | An unknown address opens a developer page; the cook's notes step opens with no visit; Schedule offers Assign on past days; stock items listed twice | Fixed | Own "not found" page, a guard, a dash, one list | +not-found.tsx, notes.tsx, views.ts, stock.tsx | Unit test for the schedule; browser for the customer not-found page and past days |
| MYAI-047 | P2 | An AI dish can tell the cook to add turmeric, cumin or other foods missing from its ingredients, because only full names such as "Cumin seeds" were looked for | Fixed | Short and Hindi names are checked too | lib/ai/model/grounding.ts | Unit test; found with the real AI |
| MYAI-048 | P3 | The AI's plan is lost when it sends an empty "fasting" value | Fixed | Empty is allowed and means not fasting | lib/ai/model/tools.ts | Unit test + real provider: refused before, accepted after |
| MYAI-049 | P1 | The built-in planner can serve soya at all four meals of a day: 230 g of dry chunks for a typical woman, 171 g for a 4-year-old | Fixed | Soya, paneer, egg and meat once a day each where another dish exists; at most 70 g of chunks a serving; smaller soya dishes | lib/ai/rule-based/engine.ts, dishes.ts, lib/domain/safety.ts, suits.ts | Unit test; 22 kinds of people measured before and after |
| MYAI-050 | P1 | People with a condition get dishes that suit it badly: banana milkshake and jaggery for diabetes, 86 g of protein against a 62 g target for kidney disease | Fixed, a dietitian must confirm the food lists | Better suited dishes are chosen first, and the reviewer is told which dishes to look at | lib/domain/suits.ts, lib/ai/rule-based/engine.ts, lib/admin/recommend.ts | Unit test; same measurement; browser: a diabetic home's plan made, reviewed, approved, confirmed and seen by the cook |
| MYAI-051 | P2 | Sprouts are served raw, also to pregnant people and children; children under 5 get whole nuts | Fixed | Sprouts are steamed; nut dishes are avoided under 5 | lib/ai/rule-based/dishes.ts, lib/domain/suits.ts | Unit test |
| MYAI-052 | P2 | The AI model repeats soya in a day and puts 2 g of salt in each dish | Fixed | Such a dish is replaced by a built-in one; salt is cut to 1 g a serving | lib/ai/model/engine.ts, request.ts | Unit test; found with the real AI |
| MYAI-053 | P2 | Every Edit link on a person's page opens step 1 of sign-up, and Profile has no way to edit food, health or tastes | Fixed | Each link opens its own step; two links added on Profile | apps/customer member/[id].tsx, profile.tsx | Browser |
| MYAI-054 | P3 | Screens say "the AI checks" a health plan, though the app's rules and the team do | Fixed | They say "we check" | lib/onboarding/form-spec.ts, fasting.tsx, member/[id].tsx | Browser |


## All changed files

On branch `audit/full-system-e2e`.

- changed: `.github/workflows/ci.yml`
- changed: `app/admin/(screens)/[screen]/page.tsx`
- changed: `app/admin/(screens)/assign/page.tsx`
- changed: `app/family/[token]/family-page.tsx`
- changed: `apps/cook/src/account-ui.tsx`
- changed: `apps/cook/src/app/apply/[step].tsx`
- changed: `apps/cook/src/app/finish.tsx`
- changed: `apps/cook/src/app/help.tsx`
- changed: `apps/cook/src/app/ingredients.tsx`
- changed: `apps/cook/src/app/log/dishes.tsx`
- changed: `apps/cook/src/app/log/leftovers.tsx`
- changed: `apps/cook/src/app/log/notes.tsx`
- changed: `apps/cook/src/app/log/review.tsx`
- changed: `apps/cook/src/app/log/saved.tsx`
- changed: `apps/cook/src/app/log/stock.tsx`
- changed: `apps/cook/src/app/sign-in.tsx`
- changed: `apps/cook/src/components.tsx`
- changed: `apps/cook/src/cook-data.ts`
- changed: `apps/cook/src/log-state.tsx`
- changed: `apps/cook/src/outbox.ts`
- changed: `apps/cook/src/theme.ts`
- changed: `apps/cook/src/visit-ui.tsx`
- changed: `apps/customer/src/app/(app)/choose-plan.tsx`
- changed: `apps/customer/src/app/(app)/complaint.tsx`
- changed: `apps/customer/src/app/(app)/fasting.tsx`
- changed: `apps/customer/src/app/(app)/groceries.tsx`
- changed: `apps/customer/src/app/(app)/household.tsx`
- changed: `apps/customer/src/app/(app)/index.tsx`
- changed: `apps/customer/src/app/(app)/meal-history.tsx`
- changed: `apps/customer/src/app/(app)/member/[id].tsx`
- changed: `apps/customer/src/app/(app)/nutrition.tsx`
- changed: `apps/customer/src/app/(app)/pantry.tsx`
- changed: `apps/customer/src/app/(app)/plan.tsx`
- changed: `apps/customer/src/app/(app)/rate/[meal].tsx`
- changed: `apps/customer/src/app/(app)/subscription.tsx`
- changed: `apps/customer/src/app/(app)/today.tsx`
- changed: `apps/customer/src/app/sign-in.tsx`
- changed: `apps/customer/src/auth-ui.tsx`
- changed: `apps/customer/src/avatar.tsx`
- changed: `apps/customer/src/components.tsx`
- changed: `apps/customer/src/fields.tsx`
- changed: `apps/customer/src/shell.tsx`
- changed: `apps/customer/src/theme.ts`
- changed: `components/admin/admin.css`
- changed: `components/admin/assign-screen.tsx`
- changed: `components/admin/assignments-screen.tsx`
- changed: `components/admin/ui.tsx`
- changed: `components/admin/verification-screen.tsx`
- changed: `db/tests/billing.test.sql`
- changed: `db/tests/cook_dishes.test.sql`
- changed: `lib/admin/board.test.ts`
- changed: `lib/admin/board.ts`
- changed: `lib/admin/screens/data.ts`
- changed: `lib/admin/screens/day.test.ts`
- changed: `lib/admin/screens/day.ts`
- changed: `lib/admin/screens/views.test.ts`
- changed: `lib/admin/screens/views.ts`
- changed: `lib/ai/generate-plan.ts`
- changed: `lib/ai/model/grounding.ts`
- changed: `lib/ai/model/model.test.ts`
- changed: `lib/ai/rule-based/engine.ts`
- changed: `lib/ai/rule-based/rule-based.test.ts`
- changed: `lib/ai/types.ts`
- changed: `lib/billing/billing.test.ts`
- changed: `lib/billing/lifecycle.ts`
- changed: `lib/cook/application.test.ts`
- changed: `lib/cook/application.ts`
- changed: `lib/cook/dish-check.test.ts`
- changed: `lib/cook/dish-check.ts`
- changed: `lib/cook/dish-service.test.ts`
- changed: `lib/cook/dish-service.ts`
- changed: `lib/cook/log.test.ts`
- changed: `lib/cook/log.ts`
- changed: `lib/onboarding/allergens.test.ts`
- changed: `lib/onboarding/allergens.ts`
- changed: `lib/onboarding/from-rows.test.ts`
- changed: `lib/onboarding/from-rows.ts`
- changed: `lib/onboarding/lists.test.ts`
- changed: `lib/onboarding/to-household-draft.ts`
- changed: `lib/plan-review/db-errors.test.ts`
- changed: `lib/plan-review/db-errors.ts`
- changed: `lib/plan-review/error-words.ts`
- changed: `lib/plan-review/generation.test.ts`
- changed: `lib/plan-review/generation.ts`
- changed: `lib/plan-review/screen-view.ts`
- changed: `lib/plan-review/swap.test.ts`
- changed: `lib/plan-review/swap.ts`
- new: `MYMEAL_AI_BUG_FIX_TRACKER.md`
- new: `MYMEAL_AI_COMPREHENSIVE_AUDIT_REPORT.md`
- new: `MYMEAL_AI_REAL_WORLD_E2E_TEST_REPORT.md`
- new: `db/migrations/0107_unsafe_dish_for_nobody.sql`
- new: `db/migrations/0108_unapproved_cook_loses_access.sql`
- new: `db/migrations/0109_started_medical_week.sql`
- new: `db/migrations/0110_renew_a_paid_plan.sql`
- new: `db/migrations/0111_pause_credit_counts_missed_days.sql`
- new: `db/migrations/0112_cook_stops_cover_days.sql`
- new: `db/migrations/0113_direct_allergy_write_holds.sql`
- new: `db/migrations/0114_stop_future_assignment.sql`
- new: `db/migrations/0115_staff_pause_credit.sql`
- new: `db/migrations/0116_meal_with_nobody.sql`
- new: `db/migrations/0117_no_overlapping_weeks.sql`
- new: `db/migrations/0118_one_home_per_customer.sql`
- new: `db/migrations/0119_recipe_change_holds.sql`
- new: `db/migrations/0120_typed_allergy_words.sql`
- new: `db/migrations/0121_cook_notices.sql`
- new: `db/migrations/0122_day_shows_cooking_and_address.sql`
- new: `db/migrations/0123_stock_by_kitchen_name.sql`
- new: `db/tests/allergy_direct_write_holds.test.sql`
- new: `db/tests/cook_approval_notices.test.sql`
- new: `db/tests/cook_not_approved_access.test.sql`
- new: `db/tests/cook_stops_cover_days.test.sql`
- new: `db/tests/day_shows_cooking_and_address.test.sql`
- new: `db/tests/meal_with_nobody.test.sql`
- new: `db/tests/overlapping_weeks.test.sql`
- new: `db/tests/recipe_change_holds.test.sql`
- new: `db/tests/renewal_and_pause.test.sql`
- new: `db/tests/staff_pause_credit.test.sql`
- new: `db/tests/started_medical_week.test.sql`
- new: `db/tests/stock_by_kitchen_name.test.sql`
- new: `db/tests/stop_future_assignment.test.sql`
- new: `db/tests/typed_allergy_words.test.sql`
- new: `lib/cook/dish-words.ts`

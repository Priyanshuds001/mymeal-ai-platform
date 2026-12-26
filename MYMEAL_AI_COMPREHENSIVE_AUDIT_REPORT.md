# MyMeal AI: comprehensive audit report

> **On the `dev` branch the database updates have new numbers**, because `new-fixes` already used 0107 to 0109. In this file, 0107 to 0109 are now
> 0110 to 0112, and 0111 to 0123 are now 0113 to 0125. The renewal in 0110 (MYAI-005) was left out: `0109_renewals.sql` does that job.

25 December 2026. Branch `audit/full-system-e2e`, made from `origin/new-fixes` (1fc7683). Local test stack and invented people only; no production system or data was used.

> **Update, 26 December 2026 (`new-fixes`):** a second full audit fixed MYAI-027, 035 and 038 and eight new findings (039 to 046). Only MYAI-028
> is still open in the tracker: a dietitian must sign off the nutrition values and medical limits. See `MYMEAL_AI_BUG_FIX_TRACKER.md`.

## 1. Executive summary

- The three apps start, connect to one database and complete the main journey: sign up, plan, approve a cook, assign, cook, serve, confirm eaten, rate.
- Access control is strong: all 34 attempts to reach other people's data or raise a role were refused.
- Findings confirmed by running or reading the code: 0 P0, 5 P1, 25 P2, 8 P3. Still open: 0 P1, 7 P2, 2 P3.
- End-to-end cases in the first run: 31 pass, 4 partial, 5 fail, 3 blocked, 1 not tested.
- Production readiness: **Not ready for a public launch.** The core journey is ready with conditions; see section 16 and section 22.

## 2. Architecture

| Part | What it is |
|---|---|
| Admin, API, family page | Next.js 16 (React 19), one server |
| Customer and Cook | Two Expo 58 apps sharing `lib/`; tested here in their browser build |
| Database | Supabase Postgres, schema `mymeal`, 77 tables, row rules on all, most writes through database functions |
| Sign-in | Phone code for customers and cooks, cook PIN, staff password plus authenticator code |
| Planner | Rule-based by default; an AI model behind consent and an admin switch, with the same safety checks after it |

Weak points: some rules exist twice (allergy words in TypeScript and SQL), and staff can write some tables without going through the checked functions (MYAI-020, 021).

## 3. Repository and branch comparison

| Branch | State |
|---|---|
| `origin/main` (eeedba3) | One merge commit ahead of `origin/new-fixes`; **no difference in content**. Nothing is missing from main. |
| `origin/new-fixes` (1fc7683) | Base for this audit. |
| Local `new-fixes` in the main folder | 2 commits that exist nowhere else (4c26b4d, f9f583e) and 21 behind the remote. |

**Risk:** the 2 local commits add migrations 0096 and 0097, and the remote has different migrations with the same numbers. They must be renumbered before joining the branches. This audit did not touch them. The main folder also has uncommitted changes, left as they were.

## 4. Admin findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-007 | P2 | A suspended cook keeps cover days, so those meals have no cook | Fixed |
| MYAI-008 | P2 | Turning a cook off does not flag or tell their homes | Fixed |
| MYAI-010 | P2 | Stopping an assignment that has not started fails | Fixed |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-013 | P2 | Removing the only person eating a meal leaves the meal to be cooked | Fixed |
| MYAI-018 | P2 | Nobody can see that cooking has started | Fixed |
| MYAI-019 | P2 | A cook can be assigned to a home with no address | Fixed |
| MYAI-023 | P2 | Admin pages scroll sideways on a phone | Fixed |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed |
| MYAI-027 | P2 | There is no screen to create a dietitian account | Fixed |
| MYAI-034 | P3 | The approve page says a cook can be assigned before their account is made | Fixed |
| MYAI-037 | P2 | A meal left without a cook from tomorrow is hidden until the day comes | Fixed |
| MYAI-038 | P3 | Overview can say "3 of 1 approved" cooks on shift | Fixed |

## 5. Cook findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-001 | P1 | A dish the cook types is never checked for allergies | Fixed |
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed |
| MYAI-017 | P2 | After a cook's session ends, saved work never uploads and the reason is wrong | Fixed |
| MYAI-019 | P2 | A cook can be assigned to a home with no address | Fixed |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed |
| MYAI-026 | P2 | High-severity advisories in the phone apps' dependencies | Fixed |
| MYAI-029 | P3 | An approved cook is not told | Fixed |
| MYAI-032 | P3 | Rejected cook's timeline says documents wait for the application | Fixed |
| MYAI-033 | P3 | A missing profile photo causes a failed request on every visit | Fixed |
| MYAI-036 | P2 | Rice marked as finished is never saved | Fixed |

## 6. Customer findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed |
| MYAI-005 | P1 | A paid plan cannot be renewed, and nothing ends old plans | Fixed |
| MYAI-006 | P2 | Pause credit is wrong around the 6 pm cut-off | Fixed |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-014 | P2 | Two overlapping weeks can both be confirmed | Fixed |
| MYAI-015 | P2 | Two sign-ups at once create two homes | Fixed |
| MYAI-016 | P2 | Common Hindi allergy words are not understood, and the customer is told the wrong thing | Fixed |
| MYAI-018 | P2 | Nobody can see that cooking has started | Fixed |
| MYAI-019 | P2 | A cook can be assigned to a home with no address | Fixed |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed |
| MYAI-026 | P2 | High-severity advisories in the phone apps' dependencies | Fixed |
| MYAI-030 | P3 | Three identical "will be cooking for you" messages | Fixed |
| MYAI-031 | P3 | Kitchen list shows raw values twice | Fixed |
| MYAI-033 | P3 | A missing profile photo causes a failed request on every visit | Fixed |
| MYAI-035 | P3 | The customer sees the planned dish, not what was cooked | Fixed |
| MYAI-036 | P2 | Rice marked as finished is never saved | Fixed |

## 7. Cross-platform findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-018 | P2 | Nobody can see that cooking has started | Fixed |
| MYAI-019 | P2 | A cook can be assigned to a home with no address | Fixed |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed |
| MYAI-026 | P2 | High-severity advisories in the phone apps' dependencies | Fixed |
| MYAI-033 | P3 | A missing profile photo causes a failed request on every visit | Fixed |
| MYAI-036 | P2 | Rice marked as finished is never saved | Fixed |

## 8. Database findings
Migrations 0001 to 0105 apply cleanly to Postgres 16 and 17; all 67 database tests passed before any change.

| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-001 | P1 | A dish the cook types is never checked for allergies | Fixed |
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed |
| MYAI-005 | P1 | A paid plan cannot be renewed, and nothing ends old plans | Fixed |
| MYAI-006 | P2 | Pause credit is wrong around the 6 pm cut-off | Fixed |
| MYAI-007 | P2 | A suspended cook keeps cover days, so those meals have no cook | Fixed |
| MYAI-008 | P2 | Turning a cook off does not flag or tell their homes | Fixed |
| MYAI-009 | P2 | An allergy saved straight to the table does not hold confirmed meals | Fixed |
| MYAI-010 | P2 | Stopping an assignment that has not started fails | Fixed |
| MYAI-011 | P2 | A quality reviewer can write a dietitian decision directly | Fixed in part |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-013 | P2 | Removing the only person eating a meal leaves the meal to be cooked | Fixed |
| MYAI-014 | P2 | Two overlapping weeks can both be confirmed | Fixed |
| MYAI-015 | P2 | Two sign-ups at once create two homes | Fixed |
| MYAI-020 | P2 | Operations staff can change verification flags directly in the table | Fixed |
| MYAI-021 | P2 | Ingredient changes to a recipe already in use are not rechecked | Fixed |
| MYAI-029 | P3 | An approved cook is not told | Fixed |
| MYAI-030 | P3 | Three identical "will be cooking for you" messages | Fixed |
| MYAI-036 | P2 | Rice marked as finished is never saved | Fixed |

## 9. API findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-001 | P1 | A dish the cook types is never checked for allergies | Fixed |
| MYAI-003 | P1 | AI dish text can name prawns or crab in a fish dish | Fixed |
| MYAI-009 | P2 | An allergy saved straight to the table does not hold confirmed meals | Fixed |
| MYAI-016 | P2 | Common Hindi allergy words are not understood, and the customer is told the wrong thing | Fixed |
| MYAI-022 | P2 | The standard planner ignores disliked foods | Fixed |
| MYAI-028 | P2 | Ingredient nutrition and medical limits are marked as sample data | Open |

## 10. Security

- 34 of 34 access attempts refused with real sign-in tokens: other homes, own role, self-approval, false payments, forged tokens, other cooks' documents.
- Admin pages need password and authenticator code. Unsigned payment messages are refused.
- Security headers are present; the content policy limits framing, base address and objects but not scripts.
- No key or password was found in the code by the reviewers. Dependencies: web 0 advisories; phone apps 0 after MYAI-026.
- Access issues: MYAI-011 is fixed in part. Fixed: MYAI-002, 009, 020 and 021.

## 11. AI and meal planning

The standard planner produced no unsuitable ingredient in any scenario, checked separately against the ingredient table. Broken, late and unsafe engine output was refused. The live AI model was **not** called: that needs the owner's key and permission.

| Case | Scenario | Result | Status |
|---|---|---|---|
| AI-01 | Normal, vegetarian, vegan, Jain weeks | 28 meals each, 0 unsuitable ingredients | PASS |
| AI-02 | Four allergies together | 28 meals, 0 unsafe | PASS |
| AI-03 | Vegan with disliked staples | Safe, but dislikes ignored | PARTIAL |
| AI-04 | All ten allergens and vegan | 28 meals, 0 allergens | PASS |
| AI-05 | AI down or not answering | engine_unavailable | PASS |
| AI-06 | Broken output, unknown ingredient, peanut slipped in | Refused all three | PASS |
| AI-07 | Instructions hidden in a dislike | Ignored by the standard planner | PASS |
| AI-08 | Insufficient or expired ingredients | The product has no quantities or expiry dates | NOT TESTED |
| AI-09 | The real AI model | Run on 2026-12-26 with made-up families, one day each: it planned for 2 of 5 adult families. The account's limit of 8,000 tokens a minute stopped a full week. Two bugs found and fixed (MYAI-047, 048). Tried again the same day with 8 runs of one day each: it finished 1 (vegan, suitable apart from soya twice and too much salt, MYAI-052); the built-in planner served the other 7. The limits of 8,000 tokens a minute and 200,000 a day stopped most of them. The fixes for MYAI-052 and the reminder (AC-AI-35) have unit tests only, because the AI sent no plan after them | PARTLY TESTED |

## 12. UI, UX and accessibility
Customer and cook screens fit 360, 768 and 1366 px. Before the fixes Admin fitted only 768 and 1366 px; now it fits 360 px too. Findings: MYAI-018, 019, 023, 024, 031 to 035.

## 13. Performance

Measured on one Windows laptop with about 2 GB of free memory, production web build, local database, one run. These are not production figures.

| What | Load | Median | 95th percentile |
|---|---|---|---|
| Admin sign-in page | 60 requests, one at a time | 30 ms | 42 ms |
| Admin sign-in page | 200 requests, 20 at a time | 421 ms | 646 ms |
| Plan request, plan exists | 10, one at a time | 136 ms | 315 ms |
| First plan, home 1 and home 2 | 1 each | 626 ms and 2,242 ms | - |

Web static files total 1,083 KB before compression. No load test at production scale was done.

## 14. Testing

| Check | Before any change |
|---|---|
| Unit tests | 1524 passed, 1 skipped (needs a real AI key) |
| Database tests | 67 passed, 0 failed |
| Lint, type checks of the 3 apps | Clean |
| Web production build | Succeeds |
| Browser end-to-end tests | None in the project; this audit used its own scripts |

## 15. CI/CD, logging and monitoring

MYAI-025 covers CI. Deployment, production logs, alerts, backups and rollback could not be examined: **Unable to determine**.

## 16. Production readiness

| Area | Rating | Why |
|---|---|---|
| Core journey | Ready with conditions | Proven in browsers on a local stack. Try it on real phones and a staging copy first |
| Allergy safety | Ready with conditions | Known gaps closed and retested. Ingredient data is still marked as sample |
| Access control | Ready with conditions | Probes refused. MYAI-011 and 020 need a decision |
| Payments | Not ready | Never run against a payment provider; the daily job that ends old plans (0106) has not run on a live database |
| Medical plans | Not ready | MYAI-028: a dietitian must sign off the values |
| Accessibility | Ready with conditions | No automatic faults in the browser build; no screen reader or phone was used |
| Performance at scale | Unable to determine | Only small local measurements |
| Operations, monitoring, backups | Unable to determine | No access |

## 17. Critic review findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-004 | P1 | A small change in a started medical week stops all of that home's cooking | Fixed |
| MYAI-005 | P1 | A paid plan cannot be renewed, and nothing ends old plans | Fixed |
| MYAI-007 | P2 | A suspended cook keeps cover days, so those meals have no cook | Fixed |
| MYAI-008 | P2 | Turning a cook off does not flag or tell their homes | Fixed |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-013 | P2 | Removing the only person eating a meal leaves the meal to be cooked | Fixed |
| MYAI-014 | P2 | Two overlapping weeks can both be confirmed | Fixed |
| MYAI-015 | P2 | Two sign-ups at once create two homes | Fixed |
| MYAI-022 | P2 | The standard planner ignores disliked foods | Fixed |
| MYAI-027 | P2 | There is no screen to create a dietitian account | Fixed |
| MYAI-029 | P3 | An approved cook is not told | Fixed |

## 18. ECC review findings
| ID | Severity | Finding | Status |
|---|---|---|---|
| MYAI-002 | P1 | A cook rejected after approval keeps seeing homes and addresses | Fixed |
| MYAI-003 | P1 | AI dish text can name prawns or crab in a fish dish | Fixed |
| MYAI-005 | P1 | A paid plan cannot be renewed, and nothing ends old plans | Fixed |
| MYAI-006 | P2 | Pause credit is wrong around the 6 pm cut-off | Fixed |
| MYAI-009 | P2 | An allergy saved straight to the table does not hold confirmed meals | Fixed |
| MYAI-010 | P2 | Stopping an assignment that has not started fails | Fixed |
| MYAI-011 | P2 | A quality reviewer can write a dietitian decision directly | Fixed in part |
| MYAI-012 | P2 | A pause made by staff gives no credit and the customer can undo it | Fixed in part |
| MYAI-014 | P2 | Two overlapping weeks can both be confirmed | Fixed |
| MYAI-015 | P2 | Two sign-ups at once create two homes | Fixed |
| MYAI-020 | P2 | Operations staff can change verification flags directly in the table | Fixed |
| MYAI-021 | P2 | Ingredient changes to a recipe already in use are not rechecked | Fixed |
| MYAI-024 | P2 | Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only) | Fixed |
| MYAI-025 | P2 | CI does not run the database tests, a build, app lint or a dependency check | Added, not proven |
| MYAI-028 | P2 | Ingredient nutrition and medical limits are marked as sample data | Open |

## 19. Harness² review

`google-research/harness2` was read, not run. It tunes AI agent setups against three fixed benchmarks, runs on Linux only and needs a paid Google Cloud account. It cannot review code or test an application, so it was not applicable. The third review was direct testing of the running apps: 17 findings.

## 20. Consolidated findings

### MYAI-001 (P1) A dish the cook types is never checked for allergies

- **App / component:** Cook, API, DB / lib/cook/dish-check.ts, /api/cook/dishes, cook_save_log
- **Root cause:** `checkDish` returns null for any name not in the dish library, so no check is stored and the database has nothing to refuse. Several names on the cook's own pick list (Kheer, Paneer bhurji, Shrikhand) are not library names either.
- **Reproduce:** Home with a peanut allergy. Cook logs dinner, Choose your own, Other, types "Peanut chikki", submits.
- **Expected:** AC-COOK-28 and 29: a typed dish still goes through the allergen check on its name; a failing dish is refused.
- **Actual:** The log was saved with Peanut chikki, unchecked, with no warning about peanut.
- **Evidence:** Browser run in the cook app; visit_logs row had made = Peanut chikki, unchecked = ["Peanut chikki"]; dish_checks had no row.
- **Recommended:** Check the words of a typed name against each eater's allergies and diet; store a refusal so the database blocks it.
- **Tests:** Unit tests for typed names; browser retest.
- **Source:** Direct test
- **Status:** Fixed. The server and the phone both check typed dishes; a dish that could not be checked and names a risk is blocked

### MYAI-002 (P1) A cook rejected after approval keeps seeing homes and addresses

- **App / component:** Admin, Cook, DB / review_cook, cook_guard, cook_on_duty
- **Root cause:** Access checks look at active, suspended and removed, never at verification_status. review_cook does not flag the cook's homes.
- **Reproduce:** Approve a cook, assign a home, then reject the cook (for example after a failed police check). Read household_addresses and cook_today as the cook.
- **Expected:** Access ends at once and the homes are marked as needing a new cook.
- **Actual:** The cook still read the address, today's visits and the visit details. needs_replacement stayed false.
- **Evidence:** SQL probe with the cook's identity.
- **Recommended:** Require an approved status in both checks; flag and tell the homes on rejection.
- **Tests:** SQL test
- **Source:** Critic, ECC database review
- **Status:** Fixed. Every cook function now needs an approved cook

### MYAI-003 (P1) AI dish text can name prawns or crab in a fish dish

- **App / component:** API (AI planner) / lib/ai/model/grounding.ts
- **Root cause:** Shellfish words are listed under fish, and a word list is skipped when the dish really contains that allergen. A fish dish therefore clears prawn and crab for someone allergic to shellfish only.
- **Reproduce:** mentionsUnlisted("Fish curry with prawns", [fish_rohu]).
- **Expected:** The word is refused because the dish does not list a shellfish ingredient.
- **Actual:** Returned null (accepted).
- **Evidence:** Code reading, then a failing unit test. Only affects plans written by the AI model, not the rule-based planner.
- **Recommended:** Give shellfish its own word list.
- **Tests:** Unit test
- **Source:** ECC code review
- **Status:** Fixed. Shellfish words in dish text are checked against the ingredients

### MYAI-004 (P1) A small change in a started medical week stops all of that home's cooking

- **App / component:** Customer, Cook, DB / set_portion, choose_swap, touch_plan_after_change
- **Root cause:** The guard for a started plan checks for status in_progress, but nothing ever sets that status. Changing one portion sends the whole week back to review, including today's meal.
- **Reproduce:** Medical home, dietitian-approved week that began 3 days ago. Customer changes a portion for a meal 3 days ahead.
- **Expected:** "This plan has started; contact support to change it."
- **Actual:** Plan went to pending_dietitian_review and the cook's list for today became empty.
- **Evidence:** SQL probe: 1 meal today before, 0 after.
- **Recommended:** Treat a confirmed week whose first day has arrived as started.
- **Tests:** SQL test
- **Source:** Critic
- **Status:** Fixed. Once a medical week has started, the customer can no longer change it, so it is not sent back to review and cooking continues

### MYAI-005 (P1) A paid plan cannot be renewed, and nothing ends old plans

- **App / component:** Customer, DB / begin_checkout, expire_subscriptions
- **Root cause:** begin_checkout refuses whenever an active paid plan exists, even after its last paid day. Only expire_subscriptions would release it, and nothing calls that function. (record_payment_event already supports renewals.)
- **Reproduce:** Active weekly plan that ended yesterday, price set. Call begin_checkout.
- **Expected:** A renewal checkout for the same plan.
- **Actual:** Error: you already have a plan.
- **Evidence:** SQL probe; search of the repo found no caller or schedule.
- **Recommended:** Let begin_checkout return the same subscription for renewal once it is about to end. The schedule needs an owner decision.
- **Tests:** SQL test
- **Source:** Critic, ECC database review
- **Status:** Fixed. An active plan can be renewed. Old plans are ended by the daily job added separately in 0106

### MYAI-006 (P2) Pause credit is wrong around the 6 pm cut-off

- **App / component:** Customer, DB / pause_subscription, resume_subscription
- **Root cause:** Credit was counted in calendar days from the day of the pause, not from the first day whose meals could still be stopped (meals close at 6 pm the evening before).
- **Reproduce:** Pause late at night, resume just after midnight. Or pause in the morning, resume that evening.
- **Expected:** Credit equals the days not cooked.
- **Actual:** First case: a free day. Second case: a lost day.
- **Evidence:** SQL probe
- **Recommended:** Count from the first day that was really stopped to the first day that is cooked again.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Fixed. Credit counts from the first stopped day to the first cooked day

### MYAI-007 (P2) A suspended cook keeps cover days, so those meals have no cook

- **App / component:** Admin, DB / suspend_cook, assignment_overrides
- **Root cause:** One-day cover is stored separately and is not cleared when the cover cook is suspended.
- **Reproduce:** Cook B covers cook A tomorrow; suspend B.
- **Expected:** The day goes back to A, or is flagged.
- **Actual:** A does not see the meal, B is blocked, nobody is told.
- **Evidence:** SQL probe: A 0 meals, B 1 meal.
- **Recommended:** Remove the future cover days of a cook who can no longer work.
- **Tests:** SQL test
- **Source:** Critic
- **Status:** Fixed. Suspending a cook frees their cover days

### MYAI-008 (P2) Turning a cook off does not flag or tell their homes

- **App / component:** Admin, DB / set_cook_active
- **Root cause:** Unlike suspend_cook, it only ends the sessions.
- **Reproduce:** Turn off an assigned cook.
- **Expected:** Same follow-up as a suspension.
- **Actual:** needs_replacement false, no message to the home.
- **Evidence:** SQL probe
- **Recommended:** Share the follow-up with suspend_cook.
- **Tests:** SQL test
- **Source:** Critic
- **Status:** Fixed. Turning a cook off flags the homes and tells them

### MYAI-009 (P2) An allergy saved straight to the table does not hold confirmed meals

- **App / component:** DB, API / allergies and health_profiles triggers
- **Root cause:** The apps save through save_household_answers, which flags the week. A customer's own token may also write the table, which does not.
- **Reproduce:** Confirmed week; insert a peanut allergy with the customer's token through the data API.
- **Expected:** The week is held until it is rechecked.
- **Actual:** open_unsafe_flags 0; the cook still sees today's meal.
- **Evidence:** SQL probe
- **Recommended:** Flag the plans from a trigger, for every writer.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Fixed. Direct writes of an allergy or diet hold the week too

### MYAI-010 (P2) Stopping an assignment that has not started fails

- **App / component:** Admin, DB / stop_assignment_after_today
- **Root cause:** It sets needs_assignment on an accepted row, which the status rule forbids.
- **Reproduce:** Accepted assignment starting in 5 days; stop it.
- **Expected:** The home goes back to needing a cook.
- **Actual:** an assignment cannot go from accepted to needs_assignment
- **Evidence:** SQL probe
- **Recommended:** Close the row and open a new one, as for a running assignment.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Fixed. A future assignment can be stopped

### MYAI-011 (P2) A quality reviewer can write a dietitian decision directly

- **App / component:** DB / dietitian_reviews policy
- **Root cause:** The insert policy accepts staff who are not dietitians.
- **Reproduce:** As ai_quality, insert a rejected review.
- **Expected:** Refused.
- **Actual:** Row inserted and the confirmed plan became rejected.
- **Evidence:** SQL probe
- **Recommended:** Needs an owner decision on who may review; see remaining work.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Open. Owner decision: who besides a dietitian may review

### MYAI-012 (P2) A pause made by staff gives no credit and the customer can undo it

- **App / component:** Admin, Customer, DB / set_service
- **Root cause:** paused_from is not set.
- **Reproduce:** Support pauses a home; the customer resumes.
- **Expected:** Paused days are credited.
- **Actual:** paused_from empty, so credit is 0; the customer could resume.
- **Evidence:** SQL probe
- **Recommended:** Set paused_from. Whether a customer may undo it is an owner decision.
- **Tests:** SQL test
- **Source:** ECC database review, Critic
- **Status:** Fixed in part. A staff pause now gives credit. Whether a customer may undo it is an owner decision

### MYAI-013 (P2) Removing the only person eating a meal leaves the meal to be cooked

- **App / component:** Admin, DB / admin_remove_member
- **Root cause:** Meal eaters are deleted with the person; the meal stays scheduled.
- **Reproduce:** Remove a member who is the only eater of a future meal.
- **Expected:** The meal is skipped.
- **Actual:** status scheduled, 0 eaters.
- **Evidence:** SQL probe
- **Recommended:** Skip future meals that have nobody left.
- **Tests:** SQL test
- **Source:** Critic
- **Status:** Fixed. A meal with nobody left to eat it is skipped and the cook is told

### MYAI-014 (P2) Two overlapping weeks can both be confirmed

- **App / component:** Customer, DB / confirm_plan
- **Root cause:** No overlap check.
- **Reproduce:** Two draft plans sharing days; confirm both.
- **Expected:** The second is refused.
- **Actual:** Both confirmed; two lunches on the same day.
- **Evidence:** SQL probe
- **Recommended:** Refuse a plan that overlaps a confirmed one.
- **Tests:** SQL test
- **Source:** Critic, ECC database review
- **Status:** Fixed. Two confirmed dishes for the same meal and day are refused

### MYAI-015 (P2) Two sign-ups at once create two homes

- **App / component:** Customer, DB / start_household
- **Root cause:** Select then insert with no lock.
- **Reproduce:** Two simultaneous start_household calls for one person.
- **Expected:** One home.
- **Actual:** 2 homes.
- **Evidence:** Two real database connections, run together
- **Recommended:** Lock per person.
- **Tests:** Concurrent test
- **Source:** Critic, ECC database review
- **Status:** Fixed. The second sign-up now waits for the first and reuses its home

### MYAI-016 (P2) Common Hindi allergy words are not understood, and the customer is told the wrong thing

- **App / component:** Customer, API / lib/onboarding/allergens.ts, CUSTOMER_MESSAGE
- **Root cause:** The word list has English names only. When a word is unknown the plan is refused (safe) but the message says a plan is being prepared.
- **Reproduce:** Type "kaju" as an allergy and make a plan.
- **Expected:** kaju is read as cashew; for an unknown word the customer learns that the team must check it.
- **Actual:** "Your plan is being prepared. We will let you know when it is ready." Nothing was being prepared.
- **Evidence:** Browser run with customer 2
- **Recommended:** Add common Hindi words in the app and the database list; say why the plan is waiting.
- **Tests:** Unit and SQL tests
- **Source:** Direct test
- **Status:** Fixed. Common Hindi words understood; an unknown word gives a clear waiting message and a notice when staff have matched it

### MYAI-017 (P2) After a cook's session ends, saved work never uploads and the reason is wrong

- **App / component:** Cook / apps/cook/src/cook-data.ts, log/saved.tsx
- **Root cause:** A 401 is treated like no connection.
- **Reproduce:** Create the cook's PIN account while the cook is signed in, then submit a log.
- **Expected:** The cook is asked to sign in again.
- **Actual:** "It uploads when you are connected again"; it uploaded only after signing in again.
- **Evidence:** Browser run; the server returned 401
- **Recommended:** Tell a sign-in problem apart from a connection problem.
- **Tests:** Unit test, browser retest
- **Source:** Direct test
- **Status:** Fixed. The app renews the sign-in once, then says plainly that it ended

### MYAI-018 (P2) Nobody can see that cooking has started

- **App / component:** Customer, Admin / customer today, admin today
- **Root cause:** The status preparing is stored but not shown.
- **Reproduce:** Cook starts preparing; open customer Today and admin Operations today.
- **Expected:** A "being cooked" state.
- **Actual:** Customer sees nothing; admin shows Upcoming.
- **Evidence:** Browser run, meals.status = preparing
- **Recommended:** Show the state.
- **Tests:** Unit test
- **Source:** Direct test
- **Status:** Fixed. "Being cooked" shows in Customer and Admin

### MYAI-019 (P2) A cook can be assigned to a home with no address

- **App / component:** Admin, Customer, Cook / assign screen, onboarding
- **Root cause:** Onboarding never asks for an address and the assign page does not warn.
- **Reproduce:** Assign cook 2 to home 2 with no address.
- **Expected:** A warning before assigning.
- **Actual:** Assigned and accepted; the cook sees "The address has not been added" on the day.
- **Evidence:** Browser run, both homes
- **Recommended:** Warn on the assign page.
- **Tests:** Unit test
- **Source:** Direct test
- **Status:** Fixed. The assign page warns when a home has no address

### MYAI-020 (P2) Operations staff can change verification flags directly in the table

- **App / component:** DB / cook_profiles policy
- **Root cause:** The data API allows operations to update suspended and background_recorded, skipping review_cook and its audit record.
- **Reproduce:** As operations, update cook_profiles.
- **Expected:** Only through the review functions.
- **Actual:** Update accepted.
- **Evidence:** SQL probe
- **Recommended:** Limit columns that can be written directly. Needs a check of every admin write first.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Open. Owner decision: closing direct table writes may break staff routines not seen here

### MYAI-021 (P2) Ingredient changes to a recipe already in use are not rechecked

- **App / component:** DB / recipe_ingredients policy
- **Root cause:** Staff may write recipe lines directly.
- **Reproduce:** As ai_quality, add peanut to a recipe that is in a confirmed week.
- **Expected:** The meals are held.
- **Actual:** Insert accepted, nothing held.
- **Evidence:** SQL probe
- **Recommended:** Hold the affected plans from a trigger.
- **Tests:** SQL test
- **Source:** ECC database review
- **Status:** Fixed. Confirmed meals are held for a recheck when their recipe changes

### MYAI-022 (P2) The standard planner ignores disliked foods

- **App / component:** API (planner) / lib/ai/rule-based/engine.ts
- **Root cause:** Dislikes are sent only to the AI model.
- **Reproduce:** Plan for a person who dislikes dal, rice, roti, tofu.
- **Expected:** Other dishes preferred.
- **Actual:** Same dishes as without dislikes.
- **Evidence:** Scenario run and code search
- **Recommended:** Prefer dishes without disliked food.
- **Tests:** Unit test
- **Source:** Critic
- **Status:** Fixed. The planner avoids disliked foods when another safe dish exists

### MYAI-023 (P2) Admin pages scroll sideways on a phone

- **App / component:** Admin / components/admin/admin.css
- **Root cause:** Tables and headers are wider than a 360 px screen.
- **Reproduce:** Open any admin page at 360 px.
- **Expected:** No sideways page scroll.
- **Actual:** 22 of 25 pages overflow by 5 to 133 px. None at 768 or 1366 px.
- **Evidence:** Automated sweep
- **Recommended:** Let the content area scroll inside itself.
- **Tests:** Sweep
- **Source:** Direct test
- **Status:** Fixed. On a phone the menu sits above the page and wide tables scroll inside themselves. The first fix was not enough; the final sweep showed it

### MYAI-024 (P2) Screen readers cannot tell which option is chosen (phone apps: proven in the browser build only)

- **App / component:** Customer, Cook, Admin / choose-plan, tab bars, today
- **Root cause:** Radio buttons without aria-checked, tabs without a tablist, unnamed progress bars.
- **Reproduce:** axe scan of all screens.
- **Expected:** No critical violations.
- **Actual:** aria-required-attr on 6 customer screens, aria-required-parent on 9 cook screens, aria-allowed-attr on 1 admin screen; low contrast on 13 customer, 1 cook and 12 admin screens.
- **Evidence:** axe-core, WCAG 2.1 A and AA
- **Recommended:** Add the missing states and roles.
- **Tests:** axe sweep
- **Source:** Direct test, ECC code review
- **Status:** Fixed. Chosen state added to options, progress bars named, weak colours darkened

### MYAI-025 (P2) CI does not run the database tests, a build, app lint or a dependency check

- **App / component:** CI / `.github/workflows/ci.yml`
- **Root cause:** Only unit tests, type checks and web lint run.
- **Reproduce:** Read the workflow.
- **Expected:** A broken migration or build is caught before merging.
- **Actual:** 67 database test files never run in CI.
- **Evidence:** Workflow file
- **Recommended:** Add the jobs.
- **Tests:** CI run (needs a push)
- **Source:** ECC code review
- **Status:** Added, not proven. CI now runs the database tests, a build and a dependency check. The phone apps' lint is still missing

### MYAI-026 (P2) High-severity advisories in the phone apps' dependencies

- **App / component:** Customer, Cook / css-select, domutils (through Expo web)
- **Root cause:** Transitive packages.
- **Reproduce:** npm audit --omit=dev in each app.
- **Expected:** None high.
- **Actual:** 2 high, 5 moderate in each app. Web: 0.
- **Evidence:** npm audit
- **Recommended:** npm offers no compatible update: react-native-svg 15 needs css-select 5 and the fix is in 7.
- **Tests:** npm audit
- **Source:** Direct test
- **Status:** Fixed. Patched css-select 7 and minimatch 11 are forced with npm overrides in both apps; npm audit now reports 0. Not run on a real phone

### MYAI-027 (P2) There is no screen to create a dietitian account

- **App / component:** Admin / team screens
- **Root cause:** Medical plans need a dietitian's approval, but the team page offers admin roles only.
- **Reproduce:** Read team screens and functions.
- **Expected:** A dietitian can be added.
- **Actual:** Not possible without database access.
- **Evidence:** Code reading only
- **Recommended:** Product decision
- **Tests:** -
- **Source:** Critic
- **Status:** Open. New feature: needs a design and owner decision

### MYAI-028 (P2) Ingredient nutrition and medical limits are marked as sample data

- **App / component:** API / lib/domain/sample-ingredients.ts
- **Root cause:** The live planner uses sample figures awaiting a dietitian's sign-off.
- **Reproduce:** Read the file and its imports.
- **Expected:** Signed-off data before real customers.
- **Actual:** Sample data in the live path.
- **Evidence:** Code reading only
- **Recommended:** A dietitian must confirm the data
- **Tests:** -
- **Source:** ECC code review
- **Status:** Open. A dietitian must supply and sign off real values. Do not sell medical plans before that

### MYAI-029 (P3) An approved cook is not told

- **App / component:** Cook, DB / review_cook
- **Root cause:** Only a rejection sends a notice.
- **Reproduce:** Approve a cook.
- **Expected:** A notice.
- **Actual:** None.
- **Evidence:** Function body and browser run
- **Recommended:** Send one.
- **Tests:** SQL test
- **Source:** Critic
- **Status:** Fixed. The cook gets a notice

### MYAI-030 (P3) Three identical "will be cooking for you" messages

- **App / component:** Customer, DB / assignment notice
- **Root cause:** One message per meal visit.
- **Reproduce:** Assign one cook to three meals.
- **Expected:** One message.
- **Actual:** Three.
- **Evidence:** Browser run, both homes
- **Recommended:** Do not repeat the same message on the same day.
- **Tests:** SQL test
- **Source:** Direct test
- **Status:** Fixed. One message per cook and home

### MYAI-031 (P3) Kitchen list shows raw values twice

- **App / component:** Customer / profile
- **Root cause:** Default values gas_stove, pressure_cooker differ from the options.
- **Reproduce:** Finish onboarding, open Profile.
- **Expected:** Gas stove, Pressure cooker.
- **Actual:** gas_stove, pressure_cooker, Gas stove, Pressure cooker.
- **Evidence:** Browser run
- **Recommended:** Map old values to the labels.
- **Tests:** Unit test
- **Source:** Direct test
- **Status:** Fixed. Kitchen items show once, in plain words

### MYAI-032 (P3) Rejected cook's timeline says documents wait for the application

- **App / component:** Cook / application screen
- **Root cause:** Rejected status has no own text.
- **Reproduce:** Open the application as a rejected cook.
- **Expected:** Checked, not approved.
- **Actual:** "Starts after you send your application".
- **Evidence:** Browser run
- **Recommended:** Own text for rejected.
- **Tests:** Unit test
- **Source:** Direct test
- **Status:** Fixed. The timeline shows the real state

### MYAI-033 (P3) A missing profile photo causes a failed request on every visit

- **App / component:** Customer, Cook / avatar
- **Root cause:** A link is signed without knowing whether a photo exists.
- **Reproduce:** Open home with no photo.
- **Expected:** No failed request.
- **Actual:** HTTP 400 each time.
- **Evidence:** Browser network log
- **Recommended:** Only ask when a photo exists.
- **Tests:** Browser sweep
- **Source:** Direct test
- **Status:** Fixed. The app looks for the photo first

### MYAI-034 (P3) The approve page says a cook can be assigned before their account is made

- **App / component:** Admin / verification-screen.tsx
- **Root cause:** The step "Create account" is not mentioned.
- **Reproduce:** Approve a cook.
- **Expected:** The next step is named.
- **Actual:** Says the cook appears on the Assign page.
- **Evidence:** Browser run
- **Recommended:** Correct the sentence.
- **Tests:** Component test
- **Source:** Direct test
- **Status:** Fixed. The text now says to create the account first

### MYAI-035 (P3) The customer sees the planned dish, not what was cooked

- **App / component:** Customer / today, rating
- **Root cause:** The log's dishes are not shown.
- **Reproduce:** Cook logs another dish.
- **Expected:** The dish that was made.
- **Actual:** The planned dish.
- **Evidence:** Browser run
- **Recommended:** Product decision
- **Tests:** -
- **Source:** Direct test
- **Status:** Open. Product decision: whether and how to show a changed dish

### MYAI-036 (P2) Rice marked as finished is never saved

- **App / component:** Cook, Customer, DB / cook_save_log, log/stock
- **Root cause:** The stock step offers "Rice", but the ingredient is named "Rice, white" and only the full name matched. Typing Curd or Atta failed the same way.
- **Reproduce:** Log a meal, mark Rice as Finished, submit.
- **Expected:** Rice shows as out in the family's Pantry.
- **Actual:** "Stock not saved: Rice"; the Pantry did not show it.
- **Evidence:** Browser run (final journey)
- **Recommended:** Also match the names inside an ingredient's name.
- **Tests:** SQL test
- **Source:** Direct test
- **Status:** Fixed. Everyday names match: Rice, Curd, Atta

### MYAI-037 (P2) A meal left without a cook from tomorrow is hidden until the day comes

- **App / component:** Admin / assignmentsView, assign page
- **Root cause:** The list only looked at whether the meal had a cook today.
- **Reproduce:** Press Stop after today for one meal, open Empty, then Assign a cook.
- **Expected:** The meal is listed as open from tomorrow.
- **Actual:** Empty 0, and "Every meal of this home has a cook".
- **Evidence:** Browser run (final journey)
- **Recommended:** List open bookings that begin later, and assign from that day.
- **Tests:** Unit test, browser retest
- **Source:** Direct test
- **Status:** Fixed. Open meals that begin later are listed and can be assigned

### MYAI-038 (P3) Overview can say "3 of 1 approved" cooks on shift

- **App / component:** Admin / overview page
- **Root cause:** Cooks who worked today still count after they are rejected or turned off, but the total counts only approved cooks.
- **Reproduce:** Turn off or reject cooks after they served today; open Overview.
- **Expected:** The two numbers fit together.
- **Actual:** "Cooks on shift 3, of 1 approved".
- **Evidence:** Browser run (final journey)
- **Recommended:** Count the total from the same cooks, or reword.
- **Tests:** Unit test
- **Source:** Direct test
- **Status:** Open. Display only; found at the very end

### Reported by reviewers, not reproduced here

These come from reading code only. They are leads, not proven defects. "Ref" is the reviewer's own number.

| Ref | Suggested severity | Claim |
|---|---|---|
| C10 | P2 | Making a plan does not look at the subscription state |
| D4 | P2 | Deleting a cook or erasing a home can fail with certain assignment states |
| D9 | P2 | Staff can read diet answers without an audit record |
| D10 | P3 | A cook can open a past visit for 7 days after the assignment ended |
| D11 | P2 | Cancelling service can leave the cook attached |
| D15 | P2 | Erasing a home leaves the profile photo file |
| D17 | P2 | A cook who was only asked can read the home's meal history |
| E3, C4 | P2 | A grocery swap does not change the meal |
| C5 | P2 | The grocery list never drops items |
| E4 | P2 | A repeated payment attempt may be mishandled |
| E5 | P2 | Wrong PINs can lock out all cooks at once |
| E6, C17 | P2 | Saving on the phone is not all-or-nothing |
| E9 | P2 | If the AI's output is refused, no standard plan is made instead |
| E10 | P2 | A failed recheck is swallowed |
| E11 | P2 | Rate limits stop working when their store fails; the dish route has none |
| E12 to E23, C15, C18, C20, C21, D18 to D20 | P3 | Smaller points: email lockout, missing time limits, same-name members, placeholder controls, draft AI consent text, missing indexes, past-day cover, family link switches |

## 21. Remediation plan

1. P1 in order: 001, 002, 003, 004, 005.
2. P2 with a clear safe fix.
3. P3 wording and display.
4. Owner decisions: 011, 012 (may a customer undo it), 020, 027, 028, 035.

## 22. State after the fixes

| Check | Before | After |
|---|---|---|
| Unit tests | 1524 passed, 1 skipped | 1544 passed, 1 skipped (needs a real AI key) |
| Database tests | 67 passed | 81 passed, 0 failed |
| Lint | Clean | 0 errors, 6 warnings |
| Type checks, 3 apps | Clean | Clean |
| Web production build | Succeeds | Succeeds, also with CI's kind of placeholder settings |
| Admin pages too wide at 360 px | 22 of 25 | 0 of 25 |
| Accessibility faults (axe) | On all three apps | 0 on 73 screens |

Speed was not measured again after the fixes; section 13 shows the first run.

### Blocked

| What | Why |
|---|---|
| Live AI meal planner, full week | Tried on 2026-12-26: the Groq account's limit is too low (see AI-09) |
| SMS, Google sign-in, email, payments | Need live accounts |
| Android and iPhone builds | No device; both apps ran in their browser build |
| CI on GitHub | Needs a push, which was not allowed |
| Harness² | Not a review tool; see section 19 |

### Before a release

1. Apply migrations 0107 to 0123 to a staging database first. 0118 stops new double homes but does not merge any that already exist.
2. Renumber the two local-only migrations 0096 and 0097 in the main folder.
3. Settle the owner decisions in section 21.
4. Test payments, SMS and phone builds.

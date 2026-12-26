# 006 Plan review
Status: Built (part 1: rules in `lib/plan-review/`, migrations 0010-0011, SQL test). Part 2b (Supabase adapters) APPROVED, in progress. Part 2 (screens, Supabase adapter, server code that writes swap offers) waits for the keys in "Needs from you".
Covers: FR-CUS-04, FR-CUS-05, FR-CUS-10 (Accept and Change on the next meal), FR-CUS-19, FR-AI-05, FR-ADM-18, SAF 6.1 (dietitian gate),
NFR-03 (changes to a confirmed plan are logged). Builds on 001 (`validateMeal`, `requiresDietitianReview`), 002 (`meal_plans`, `meals`,
`dietitian_reviews`, RLS), 003 (who is signed in), 004 (consent, `profile_changes`) and 005 (`StoredPlan`, `suggestSubstitution`, `PlanStore`).

## What this delivers
What happens after a plan exists and before a cook sees it. The customer opens the weekly plan, looks at one person or at the
Together view, swaps dishes, skips meals, pauses days, and presses **Confirm week**. A flagged plan (medical, under 18, unmapped
allergy) waits for review by the AI quality admin before the customer can confirm it. A cook sees a plan only after it is confirmed.

Every swap is checked again against every hard constraint of every person who eats the dish. An unsafe swap is never offered.

Same split as 003 and 004: the rules and the database are built first and tested now; the screens and Supabase calls are part 2
and need your keys. Spec 005 left its storage ports for this spec, so part 2 also supplies the Supabase `PlanStore`,
`ValidationLog` and `ReviewQueue`.

## Shape
- `lib/plan-review/` (pure TypeScript, no I/O):
  - `swap.ts`: `swapOptions(meal, plan, household, engine, ingredients)` and `applySwap(...)`. Every candidate goes through `validateMeal` for all eaters, nutrition is recomputed from ingredients, and portions are recomputed from each person's own target.
  - `skip-pause.ts`: skip a meal, pause a date range, the cut-off, and what a pause does to the plan.
  - `together.ts`: the Together view (shared dishes, each person's portions, person-specific add-ons and fasting meals).
  - `confirm.ts`: `canConfirm(plan, reviews)`, the state machine for plan status, and who may move it.
  - `day-totals.ts`: planned kcal and macros per person per day against target (from 001).
  - `ports.ts`: `PlanReviewPort` (load plan, save swap, save skip, save pause, confirm) and a fake for tests.
- `db/migrations/0010_plan_review.sql`: `meal_swaps` (append-only evidence), `service_pauses`, `meals.skipped_reason`, a `confirm_plan` function, a trigger that locks a confirmed plan against edits except through the audited functions, and RLS.
- Part 2, after your keys exist: the Weekly plan, Today's meals, Skip and Pause screens, the Home "next meal" card, the AI monitoring review screen (FR-ADM-18), and the Supabase ports. (At build time I read `node_modules/next/dist/docs/` first.)

## Acceptance criteria
### Viewing (FR-CUS-04, FR-CUS-19)
- AC-PLN-01 A customer sees day, week and month calendars of their own household's meals only. Each meal shows its slot, time, dish, kcal and protein.
- AC-PLN-02 The week view has one tab per person and a Together tab. A person's tab shows only that person's portion. Together shows each shared dish once with every eater's portion, and lists add-ons and fasting meals under the person they belong to.
- AC-PLN-03 Each day shows planned kcal and macros against the person's target, and the words "Target met" only when within 5% of the kcal target and protein is at least 90% of its target; a day below that says "Protein below target". The figures are labelled as planned, not eaten (eaten comes in spec 009).
- AC-PLN-04 The plan shows "Safety checks passed" and the allergens avoided only when every meal has a passing record in the validation log. A plan with any meal lacking one cannot be confirmed (AC-PLN-20).
- AC-PLN-05 A member left out of the plan by 005 ("Needs details") is shown with what is missing and a link to complete it. Their meals do not appear.
- AC-PLN-06 Fasting meals and days from the member's fasting rules are marked, and a meal that breaks the fasting rule is never shown (001 rule FAST still applies after a swap).

### Swapping a dish (FR-AI-05, FR-CUS-10)
- AC-PLN-07 Pressing Swap on a meal offers at most three alternatives. Each was produced by the engine, parsed by the 005 schemas, and passed `validateMeal` for every person who eats that meal. A candidate that fails any rule is dropped silently and logged to the validation log; it is never shown.
- AC-PLN-08 Each option shows kcal and protein recomputed from ingredients and the verified nutrition table (not the engine's own numbers). An option that moves a person more than 20% from that slot's calorie share is not offered.
- AC-PLN-09 If no safe alternative exists, the screen says so and keeps the current dish. It never offers an unchecked dish and never lowers a rule to find one.
- AC-PLN-10 Choosing an option replaces the meal, recomputes portions per person from their own targets, and records a `meal_swaps` row (who, old dish, new dish, time, engine and prompt version). The swap and the record are written together or not at all.
- AC-PLN-11 A swap after the plan was confirmed is allowed until the cook's visit starts (AC-PLN-51) and sends the meal back to the cook as changed. A swap on a flagged plan re-runs the dietitian gate (AC-PLN-23).
- AC-PLN-12 Accept on the Home "next meal" card keeps the planned meal and changes nothing. Change opens the same swap options.
- AC-PLN-13 A customer can change portions (smaller, normal, larger) within the 005 portion limits. The change is a swap of the same dish and is logged the same way. Portions never change ingredients, so they cannot break an allergen or diet rule.

### Skip and pause (FR-CUS-05)
- AC-PLN-14 The cut-off for skipping or pausing a meal, or changing a portion, is 6 pm the evening before its date (India time). After it the controls are disabled and the screen says why. (The SRS leaves the time open; same default as the fasting cut-off in 004.)
- AC-PLN-15 Skipping a meal before the cut-off marks it `skipped` with a reason, tells the cook, and removes it from that day's planned totals. A skipped meal is not charged (spec 010 reads this). Until the same cut-off the customer can undo the skip, unless service is paused that day, health data or a fast changed, or a dietitian checked the plan without the meal.
- AC-PLN-16 Pausing service takes a start and end date (end not before start, start not in the past, at most 30 days). Every meal in the range before the cut-off is skipped with reason "paused"; the assigned cook is told once, not once per meal.
- AC-PLN-17 A pause can be shortened or cancelled before its end; meals already past the cut-off stay skipped. Meals inside the range that are still before the cut-off return to `scheduled` only if the plan is still valid for the person (no consent withdrawn, no allergy change since).
- AC-PLN-18 Two pauses cannot overlap. A pause outside the current plan's dates is saved and applied when that plan exists.
- AC-PLN-19 Skip and pause are the customer's own decisions: an admin can see them but cannot create or remove them (support asks the customer).

### Confirming the week (SAF 6.1)
- AC-PLN-20 **Confirm week** is available only when: the plan status is `validated` (or `pending_dietitian_review` with an approving review newer than the last change), every meal has a passing validation record, every person in the plan has consent on record (004), and no meal has an open unsafe flag.
- AC-PLN-21 Confirming sets `confirmed`, records who and when, and from that moment cooks assigned to the household can read the meals (migration 0010 changed the 002 plan policy so that cooks read only `confirmed`, `in_progress` and `completed` plans; before 0010 it let cooks read any status). A plan that is not confirmed is never visible to a cook.
- AC-PLN-22 A flagged plan (`medical_flag`) shows "Waiting for a check by our team" and Confirm week is disabled until the latest `dietitian_reviews` row for it is `approved`. A `rejected` or `changes_requested` review keeps it disabled and tells the customer so. The customer learns only the result (`plan_check_result`, 0103), never the reviewer's note or name: the note is private to staff (changed 25 December 2026). The database also refuses to confirm (002 trigger); the screen follows it, not the other way round.
- AC-PLN-23 Any change to a flagged plan after approval (swap, portion change) makes the approval stale; the plan returns to `pending_dietitian_review`. Skip and pause do not, because they remove meals and add none.
- AC-PLN-24 Withdrawing consent for a person (004) blocks Confirm week for any plan that includes them and shows "Needs details" for them. An already confirmed plan keeps running for the other people; that person's meals are held until consent returns. (This closes the follow-up from 004's healthcare review for plans; cook views are in 008.)
- AC-PLN-25 Confirming twice does nothing the second time (safe to retry on a slow network) and writes one record.

### AI monitoring review (FR-ADM-18)
- AC-PLN-26 AI quality admins and super admins see a list of plans flagged for extra checks with the reason (medical, under 18, unmapped allergy, rejected by rules after regeneration). Other admin roles do not see it.
- AC-PLN-27 Opening a plan shows each rule check per meal (rule id, person, ingredient, outcome) from the validation log and the person's flags. Health details are read through the audited function `read_health_profile` with a typed reason, so the read is in the audit log.
- AC-PLN-28 The reviewer can mark the plan **reviewed** (approved), **changes requested** with a note, or **rejected** with a note. Each writes one `dietitian_reviews` row. There is no separate dietitian screen; the dietitian role uses the same list.
- AC-PLN-29 A reviewer cannot review a plan for their own household, and a customer cannot write a review (002 RLS already denies it; tested again here).

### Database
- AC-PLN-30 `meal_swaps` cannot be updated, deleted or truncated by anyone, and a customer cannot insert rows at all: swap evidence and swap offers are written only by the database functions and the server (built stricter than first drafted).
- AC-PLN-31 A confirmed plan's meals cannot be edited by direct table writes from a customer or an admin. Changes go only through the audited swap, skip and pause functions, which write the change log.
- AC-PLN-32 A paused or skipped meal cannot move to `preparing` or later (cook side), and a meal after the cut-off cannot be skipped by a customer (checked in the database with the India date, not the phone's clock).
- AC-PLN-33 Row-level security: a customer reads only their own household's plans, meals, swaps and pauses; a cook only confirmed plans of homes they are assigned to; support reads no plan content.

### Screens (part 2)
- AC-PLN-34 The Weekly plan, Today's meals, Skip, Pause and Home next-meal screens match the design file (screen 04 and the Skip and Pause screens) and work at 375 px wide with keyboard and screen reader labels.
- AC-PLN-35 Slow or failed swap requests show a clear message and leave the plan unchanged. A double tap changes it once.

## Out of scope (other specs)
- Generating the plan (005), subscriptions and charging for skipped meals (010), eaten confirmation and nutrition scores (009), the cook's view and meal log (008), unavailable-item swaps from the grocery list (011), plan changes proposed by AI from intake (FR-AI-07, P2), the chat assistant (P3), the 28-day plan (FR-AI-06, P2).
- Notification delivery (WhatsApp or push). This spec writes the notification rows; sending is later.

## Needs from you
1. **Supabase keys** in `.env.local` and `mymeal` exposed, before part 2 (same as 003 and 004).
2. **Who reviews flagged plans.** The SRS says the AI quality admin does it with no dietitian screen. Do you have a real dietitian who will review plans before launch? If not, medical and child plans stay waiting until you have one.
3. **Cut-off time** for skip, pause and swap (default 6 pm the day before).

## Open questions (defaults used)
- Pause length limit: at most 30 days at a time (the SRS is silent). Longer is a subscription pause, spec 010.
- Swap count per meal: unlimited before the cut-off, at most three options shown each time.
- "Target met" band: within 5% of the kcal target (the design shows only the words).
- Whether a customer can swap a dish on a plan still waiting for review: no. They wait for the review, confirm the week, then swap, which sends it back for review again (AC-PLN-23). Between the approval and confirming, the meal page says to confirm first.
- Month view in part 2 shows days and meal counts only, not full meals, to keep it fast.

## Review follow-ups (ECC database and healthcare reviews, fixed in migration 0012 and `lib/plan-review/`)
Both reviews returned "needs fixes"; every finding below is fixed and tested (`db/tests/plan_review.test.sql` 101 assertions, `lib/plan-review/*.test.ts`).
- **Resuming a pause, choosing a swap and confirming now check that health data did not change after the meal was checked.** The database keeps `health_profiles.health_changed_at` (set by the server on any profile or allergy change) and refuses to resume, swap or confirm a meal checked before it (AC-PLN-17, 10, 20). A meal that cannot come back stays skipped. TypeScript mirrors this with `mealIsStale`.
- **A swap is checked again at the moment of choosing**, against the plan as it is then (skipped, paused, late, waiting for review, consent, safety core), not only when the options were offered.
- **Nobody signed in writes `meal_plans`.** Operations and super admin can no longer update plans directly (an admin could clear `medical_flag` and confirm). Plans change only through the audited functions and the server.
- **A review's time is set by the server**, and an approval must name the plan version (`reviewed_change_at` = the plan's `last_change_at`) the reviewer saw (AC-PLN-23, 28).
- **Confirm also refuses** a meal with nobody assigned, an open safety flag (`meal_plans.open_unsafe_flags`, set by the server), and a status other than validated or waiting for review. Swaps and portion changes need consent from everyone eating the meal (AC-PLN-24).
- **Ending a pause** skips closed plans, tells the cook about meals that come back, and leaves a meal skipped if its check is stale.
- **Changed rule (AC-PLN-23):** a customer cannot swap or resize a meal on a medical plan that has already started (`in_progress`); they contact support. Before, the swap sent the whole running plan back to review and hid it from the cook.
- Still true: a swap on a *confirmed* medical plan sends the whole plan back to `pending_dietitian_review` until re-approved. Raise with the product owner if that is too harsh.

## Part 2b: Supabase adapters (specs 004 and 006) — DRAFT, needs your approval
Status: Approved. Built so far: `lib/supabase/` (settings check, signed-in client, server-only admin client).

### Why the part 1 ports change
The ports written in part 1 save whole documents (`savePlan(plan)`, `saveSwap(plan, record)`). The database does not accept that, on purpose:
customers change plans only through the audited functions (0010-0012), and a swap is accepted only as "use this offer the server already
checked" (`choose_swap(offer)`). Forcing the old ports onto the database would let the adapter and the database disagree. So the port
becomes a list of operations, each one a single database call, and the database stays the final authority. The TypeScript rules stay as
pre-checks, so a screen can disable a button and say why before asking.

### Design
- **Plan review port (v2).** `load(planId)` builds a `ReviewPlan` from rows (plan, meals, recipes and their ingredient lines, eaters, profiles, allergies,
  `health_changed_at`, consent, reviews, pauses). Writes are one call each: `confirm(plan)`, `skipMeal(meal)`, `pause(household, start, end)`,
  `endPause(pause, newEnd)`, `chooseSwap(offer)`, `setPortion(meal, profile, portion)`, `recordReview(plan, decision, notes, seenChangeAt)`.
  The service keeps its checks but no longer assembles a plan to save.
- **Swap offers.** `offerSwaps(meal, options)` runs server-side with the admin client: after the safety core passes an option it inserts one
  `swap_offers` row per option and returns the offer ids. The customer picks an offer id, never a recipe.
- **Ids.** The screens keep the readable key `day:slot:people` for URLs. The adapter keeps a map from that key to the meal's uuid and refuses a key that no longer matches
  (a changed plan is a "no longer available" message, not a wrong meal).
- **Errors.** The database refuses with text messages. One table maps each known message to the existing error codes (`after_cutoff`, `no_consent`, `plan_closed`...).
  Any message not in the table becomes `save_failed` and is logged without health data.
- **Transactions.** `supabase-js` cannot group writes, so two new database functions (the next free migration number (0015 or later, because 0013 and 0014 are spec 007), tested like 0010-0012):
  - `mymeal.save_household_answers(...)`: writes the household, people, allergies, targets and the change record in one transaction, with a version check so two tabs cannot overwrite each other (004 "lost updates").
  - `mymeal.save_generated_plan(...)`: service role only. Writes recipes, ingredient lines, the plan, meals, eaters, `checked_at` and `open_unsafe_flags`, and queues review items, in one transaction.
- **Who is signed in.** The sample contexts (`lib/onboarding/dev-context.ts`, `lib/plan-review/dev-context.ts`) are replaced by the signed-in person
  from the 003 session and `decideAccess`, and the pages and actions refuse anyone else. The household comes from the session, never from a form.
- **Until SMS exists.** A development sign-in (a test email and password user in this dev project only) is allowed only when the app is not in production
  and a `DEV_SIGN_IN=1` setting is on. It cannot be switched on in production builds.

### Acceptance criteria
- AC-PLN-36 Confirm, skip, pause, end pause, choose swap, change portion and record review each make exactly one database call, and a refused call changes nothing.
- AC-PLN-37 Every refusal text the database can give for those calls maps to the same error code the TypeScript rules give for the same case; an unknown text becomes `save_failed`.
- AC-PLN-38 `offerSwaps` writes only options that passed the safety core for today's eaters, and the offer id is the only thing the customer sends back.
- AC-PLN-39 `load` returns what the database has: the same meals, portions, consent, health-change times and reviews, so `mealIsStale` and `canConfirm` give the same answer as the database.
- AC-PLN-40 `save_generated_plan` is all-or-nothing, can be called only with the service role, and a plan that fails it leaves no recipes, meals or eaters behind.
- AC-PLN-41 A signed-in customer sees and changes only their own household's plan; another customer's plan id gives "not found" (database row-level security, checked against the real project).
- AC-PLN-43 When health details change before a plan is confirmed, the plan can never be confirmed. The customer is told so and asked to make a new plan, never to confirm or to wait for our team. Saving the new one closes every such plan that shares a day with it, in the same step; if the new one fails, the old ones stay. A confirmed week paused for the dietitian counts as unusable only when a meal from today on has an old check, because the approval looks at those alone. A running week, or a confirmed one that has begun, is never closed this way.
- AC-PLN-44 The time to open a plan does not grow with the number of other homes. An access rule asks who the person is once for a read, never once for each row.
- AC-PLN-45 Home shows "Suggestions for tomorrow" (or the weekday): the checked swap options of the first day after today that can still change, one tab for each planned meal, each with calories, protein, carbs and fat for the chosen person. Choosing one asks first, then swaps the dish as on the Meal screen. With no meal that can change, the section is not shown.
- AC-PLN-46 Opening Home again within six hours reuses the suggestions, unless the plan or anyone's health details changed. An offer older than 12 minutes is asked for again before it is used.
- AC-PLN-47 Offers a day past their end, and the recipes nothing points at any more, are cleared by the daily job. A recipe used by a meal, an open offer or a choice sent to a family stays.
- AC-PLN-48 A new name is not a change of health details: the week stays checked and can still be confirmed. When only body figures changed during a running week, My plan says the dishes were checked when the week was confirmed and the new details count from the next one.
- AC-PLN-49 A plan is judged against the meals the home asked for: with lunch and dinner only, the review page's advice and "Protein below target" compare those meals with their share of the day (25, 30, 30 and 15 percent for breakfast, lunch, dinner and snack). The day's full calorie target stays on screen, and a skipped meal still counts towards the share.
- AC-PLN-50 The review screen names the dishes to look at first for a person's condition (AC-AI-32) and the days with soya at more than one meal, and says that the calorie target leaves out the extra food for pregnancy and breastfeeding.
- AC-PLN-42 In a production build the sample contexts and the development sign-in refuse to run.
- AC-PLN-51 (26 Dec 2026, the owner's decision) A dish can be swapped until the cook's visit for that meal starts, also on the day itself: the booked visit time, or the usual time for the meal while no cook is booked. Not once cooking has begun. The cook is told at once, and any ingredients they already ticked off for the old dish are cleared. The screen shows the time. Skipping, pausing and portions keep the 6 pm cut-off (AC-PLN-14).
- AC-ONB-35 (spec 004) `save_household_answers` saves the household, people, allergies, targets and change record together, and a save based on an older version is refused with a message the screen shows.
- AC-ONB-36 (spec 004) Consent and change records are appended in the same transaction as the save that caused them.

### How it is tested
- Pure mapping (rows to `ReviewPlan`, refusal text to error code) with fixture rows: unit tests, no network.
- Adapter call shapes with a fake client: the right function, the right arguments, one call each.
- The new SQL functions: the same `DO`-block technique as `db/tests/*.test.sql`, run against the project.
- One end-to-end check against the real project with a development user (sign in, onboarding, plan, confirm), run by me and listed in `specs/TRACE.md` with its result.

### Needs from you
1. Approve this section (or say what to change).
2. The service-role key in `.env.local` (only needed for the end-to-end check and the server-only admin client).
3. OK to use a development email and password sign-in for now, until the SMS provider is registered.
4. Today: confirm that a database refusal should show the customer a plain sentence and never the raw database text.

### Out of scope
SMS and Google sign-in, the Cook and Admin screens, the real language-model adapter (005b), payments and notifications.

### Part 2b finding while building (added to migration 0016)
`load(planId)` cannot rebuild a `ReviewPlan` from today's columns: the database does not keep a recipe's oil level, spice level or "packed" flag,
the plan's defaults (spice, oil, budget, equipment), the people left out of the plan and why, the plan's review reasons, or the fasting days it was built for.
Meal nutrition is not stored either; it is recomputed from the ingredient lines (SAF-04), so that stays that way. The adapter migration (0015 or later) therefore also adds
`recipes.oil_level`, `recipes.spice`, `recipes.packed`, and `meal_plans.defaults`, `meal_plans.skipped_members`, `meal_plans.reasons` and `meal_plans.fasting` (jsonb),
all written only by `save_generated_plan`. Customers cannot write them (plans are already closed to direct writes). This changes no approved rule.

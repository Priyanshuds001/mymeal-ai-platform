# 009 Meals eaten, ratings and nutrition
Status: Approved (22 Dec 2026, by the product owner's instruction to build every customer screen in the design file; every open question uses the stated default).
Covers: FR-CUS-06, FR-CUS-10 (the progress part of Home), FR-NUT-01, 02, 05 (P1); FR-NUT-03, 06, FR-CUS-07 (P2, part C); SAF-08 and SAF-09 as quoted in FR-NUT-02 and FR-AI-12.
Builds on 002 (`consumption_logs` already exists, with the rule that an unconfirmed meal adds nothing), 006 (planned totals, Today's meals), 008 (the cook marks a meal `served` and writes leftovers) and 012 (the native Customer app).

## What this delivers
The customer says what was actually eaten, and the app counts **only that**. After the cook finishes a meal, the customer sees "Waiting for your confirmation" on Today's meals and taps **Ate it**, **Partly** or **Skipped**, then can rate the meal and the cook. Home and Today's meals show calories eaten against the goal. A meal the customer never confirms shows as "not logged" and adds nothing to any total (FR-NUT-02). Nothing here is a medical measure, and the screens say so.

Planned figures (spec 006) and eaten figures stay separate, and every figure says whether it is **verified** (from the verified ingredient table) or **estimated** (FR-NUT-05). In P1 only verified figures exist; photo estimates arrive with the P3 assistant and never mix into verified totals.

Built in three parts: **A** confirm and rate (rules and database, then screens), **B** totals on Home and Today's meals, **C** (P2) nutrition views, score and meal history.

## Shape
- `lib/consumption/` (pure TypeScript, no I/O, tested first):
  - `confirm.ts`: who may confirm which meal, when, and what a confirmation is worth (`full` = 1, `partial` = the chosen share, `skipped` = 0).
  - `intake.ts`: per-person daily intake from confirmed meals only; goal, eaten, remaining.
  - `rating.ts`: rating input checks (taste, quantity, cook tags, comment) and the words that mark a comment as an allergy report.
  - `score.ts` (part C): the 100-point day score and its bands.
  - `ports.ts`: `ConsumptionPort` and a fake for tests.
- `db/migrations/NNNN_consumption.sql` (the next free number when built): `meal_ratings`; a `confirm_meal` function (append-only; the newest row per meal and person wins); a `rate_meal` function; row-level security so only the household owner reads and writes.
- Screens (native Customer app, in the design's boards): Today's meals (confirm buttons, Rate), Rate your meal, Home progress; part C adds Nutrition (four tabs) and Meal history.

## Acceptance criteria
### A. Confirming what was eaten (FR-CUS-06, FR-NUT-01)
- AC-EAT-01 A meal can be confirmed only after the cook has marked it `served` (spec 008). Before that the buttons are off and say why. Snack and Dinner stay greyed until they are served, as in the design.
- AC-EAT-02 The customer confirms **per person who eats the meal**: Ate it, Partly or Skipped. Only the household owner confirms, for everyone in the household (members have no sign-in). Confirming for a shared dish shows each eater with their own buttons and a "Same for everyone" shortcut.
- AC-EAT-03 The four outcomes are `full`, `partial`, `skipped` and `unconfirmed`. A meal nobody has confirmed is `unconfirmed` and shows as **not logged**.
- AC-EAT-04 **Partly** asks how much: "About half" or "Most of it" (the shares are in Open questions). The eaten calories and macros are the person's planned portion for that meal times the share.
- AC-EAT-05 The cook's leftover note (008 AC-COOK-25) is shown as a hint ("Sunita noted half of the dal was left") and may pre-select Partly. It never changes a total on its own: only the customer's confirmation does.
- AC-EAT-06 Each confirmation is a new row in `consumption_logs`; the newest row for a meal and person is the one that counts, and older rows stay as history. A confirmation can be changed for 48 hours after the meal was served, then it is final (a change after that goes to support).
- AC-EAT-07 `confirm_meal` runs in the database. It refuses a meal that is not the caller's household's, is not `served`, or belongs to a person who does not eat it. Another customer cannot read or write these rows (row-level security test, repeated from 002 for any new table).
- AC-EAT-08 An unconfirmed row has no calories or macros (the existing `unconfirmed_has_no_intake` constraint). A confirmed row stores the calories and macros it was computed from, so a later recipe change cannot rewrite history.

### A. Rating (FR-CUS-06)
- AC-EAT-09 After a meal is served the customer can **Rate**: taste (1 to 5 stars), quantity (Too little, Just right, Too much), the cook with tags (On time, Clean kitchen, Followed the recipe), and an optional comment. Rating does not depend on confirming, and the Rate button is active once the meal is served.
- AC-EAT-10 One rating per meal; it can be edited for 48 hours. The rating is stored against the meal and the cook who cooked it. What the cook sees of ratings (FR-COOK-19) is P2 and not built here.
- AC-EAT-11 A comment that names a listed allergen, or the words "reaction", "rash", "vomit" or "ill" (the list is in `rating.ts` and tested), also creates a **high-priority complaint** in the admin queue (007 AC-ADM-28) and shows the customer "Allergy reports are handled right away. If you had a reaction, get medical help first." The comment itself is never shown to the cook.
- AC-EAT-12 A comment is plain text, at most 500 characters, and is never sent in a push notification (012 AC-NAT-14).

### B. Totals (FR-NUT-02, FR-NUT-05, FR-CUS-10)
- AC-EAT-13 Daily intake is the sum of that person's `full` and `partial` confirmations for the day. `skipped`, `unconfirmed` and meals without a row add **nothing** (test: a day with one confirmed meal and three unconfirmed shows only the one).
- AC-EAT-14 Today's meals shows **Goal − Confirmed = Remaining** for the chosen person, as in the design. Remaining never shows a negative number; over the goal it shows "Over by N".
- AC-EAT-15 Home shows today's confirmed calories, carbs, fat and protein for the chosen person (FR-CUS-10), or "Nothing confirmed yet" with no zeros drawn as progress.
- AC-EAT-16 Every figure carries its source: **verified** (computed from the verified ingredient table and the recipe) or **estimated**. A day with any estimated item says so beside the total, and estimated items are kept in their own column, never added into the verified total (SAF-09).
- AC-EAT-17 The screens call these "planned" or "confirmed", never "consumed" or "tracked", and the first time the totals appear they say they are a guide, not medical advice.
- AC-EAT-18 For a person who fasts that day, "Skipped" for a meal their fasting rule removes is recorded as `skipped` without a prompt (006 AC-PLN-06 already removes the meal).

### C. Nutrition views, score and history (P2, FR-NUT-03, FR-NUT-06, FR-CUS-07)
- AC-EAT-19 The Nutrition screen has four tabs for the last 7 days: **Calories** (per day against the goal, average, days on target, average by meal), **Nutrients**, **Macros** (carbohydrates, fat and protein by day, average against goal) and **Score**. Days with no confirmations are shown as "not logged", not as zero.
- AC-EAT-20 "On target" means within 5% of the calorie goal, the same band as 006 AC-PLN-03.
- AC-EAT-21 **Nutrients** (fibre, sodium, calcium, iron, vitamin C) show only the nutrients the verified table actually holds, each tagged Low, On track or Over limit against its daily value. Today the table holds calories, protein, carbohydrates, fat and fibre only, so sodium, calcium, iron and vitamin C show "not available yet" until the dataset is extended (Needs from you).
- AC-EAT-22 The day **score out of 100** uses only confirmed meals: calories near goal 25, protein 20, fibre and key nutrients 20, sodium under limit 15, macro balance 10, meals confirmed 10. Bands: 90 and above Excellent, 75 to 89 Very good, 60 to 74 Good, below 60 Needs attention. The screen shows the breakdown and says "a guide, not a medical measure". A component with no data (sodium today) is left out and the score is scaled to the points that can be scored, and the screen says so.
- AC-EAT-23 **Meal history** lists past days by week or month, each meal shown as Eaten, Partly eaten, Skipped or Not logged, with the day total and "N of M meals confirmed". It repeats the line "Meals you did not confirm show as not logged and are not counted."
- AC-EAT-24 A report can be downloaded as a file for a date range. It contains only the household owner's own data.
- AC-EAT-25 Nutritional gaps and "propose meals that close them" (FR-NUT-04) are P3 and not built here.

### Screens and quality (all parts)
- AC-EAT-26 Today's meals, Rate your meal, Rate breakfast, Home progress, Nutrition and Meal history match the design file (screens 01 to 07, 11, 13 and 15) and work at 375 px wide with screen-reader labels and large text (012 AC-NAT-10).
- AC-EAT-27 A slow or failed confirmation or rating shows a plain message and changes nothing; a double tap saves once. With no connection the confirmation is kept on the phone and sent later, once (same outbox idea as 008 AC-COOK-34 and 35).
- AC-EAT-28 When the cook logs another dish than the planned one, Today's meals, Rate and Meal history name the dish that was cooked. Today's meals also says what was planned and that the calories are for the planned dish: nobody has worked out the figures of the other one.

## Out of scope (other specs)
- The cook's log and finishing the visit (008). What cooks see of ratings, hygiene and earnings (P2).
- The photo question and "log as an estimate" (FR-AI-11, 12, P3 assistant), plan changes proposed from intake (FR-AI-07, P2), gap detection (FR-NUT-04, P3).
- Push delivery of "Lunch was served, confirm what you ate" (012-D); this spec only writes the in-app notice (013).

## Needs from you
1. **A nutrient dataset with sodium, calcium, iron and vitamin C** (IFCT or another licensed table). Without it, the Nutrients tab and the full score cannot be built (AC-EAT-21, 22).
2. **The partial shares.** Default: About half = 50% and Most of it = 75%.
3. Whether the **48 hour** change window is right.

## Open questions (defaults used)
- Who confirms for a household member who is an adult: the owner does, for now (members have no sign-in; adult member sign-in is out of scope of 004).
- A meal never confirmed stays "not logged" forever; there is no auto-confirm after a time.
- Rating the cook with a score (not only tags) is out: tags and the meal's taste and quantity only.
- A comment mentioning an allergy creates a complaint automatically; the word list is a first version and the admin team can extend it.

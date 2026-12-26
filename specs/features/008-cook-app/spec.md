# 008 Cook app
Status: Approved (build it; every open question uses the stated default, including the cook avoid list by name through `cook_visit()`, which changes what 002 shows cooks)
Covers: FR-COOK-01, 04 (the cook's half), 05, 06, 11, 12, 13, 14, 16, 20, 21, 22, 23, 24, 25, 26, 28, 29. FR-COOK-27 (stock check) is built
here as the step in the log; the Pantry and the customer grocery list it feeds are spec 011. Builds on 002 (tables, row-level security), 003
(cook sign-in with name and PIN, `is_active()`, offline-safe sessions), 005 (the AI's dish suggestions) and 006 (confirmed plans), and on 007
(assignments, accept and decline from the admin's side).

## What this delivers
The app a home cook uses on a phone, in Hindi, Marathi or English, often with a poor connection: apply to join and follow the application,
see the jobs an admin assigned, accept or decline, see today's visits, open a visit, and log each meal in four steps that is saved on the phone
and uploaded when the network returns, then finish the visit. FR-COOK-22 to 26 are **P0** in the SRS, so they come first.

Two rules shape everything:
- **The cook sees only what cooking needs.** Names, fasting days, prep notes and the allergy rules for the dishes. Never a medical condition,
  weight, height or a diagnosis (FR-COOK-05, 25; the SRS "never medical conditions" note). The address appears only after accepting (FR-COOK-13).
- **People decide, the AI suggests.** The cook can use the AI's dishes, choose their own, or type a dish. Every dish, whoever chose it, goes
  through 001's safety check against the people it is for before it is saved (see AC-COOK-29).

Built in three parts, rules and database first, screens after your keys exist (the same split as 003, 004, 006 and 007):
- **A. Apply, sign in, jobs:** application and status, language, offline banner, the Jobs list and accept or decline (FR-COOK-04/11/12/13/20/29).
- **B. Today and the visit:** the Today screen and the visit screen (FR-COOK-05/14/21/22).
- **C. The four-step meal log and finishing a visit:** leftovers, dishes, stock, notes, review, offline save and upload, finish (FR-COOK-16/23 to 28).

## Shape
- `lib/cook/` (pure TypeScript, no I/O, tested first):
  - `application.ts`: the application form rules and the four status steps shown to the cook (read-only; 007 moves the steps).
  - `jobs.ts`: what a job card shows, and accept or decline (a decline needs a reason from a fixed list).
  - `today.ts`: builds the Today screen: visits, the Start button on the current meal, Skipped (Time over), fasting flags.
  - `visit.ts`: the visit screen's content: household and member names, address after accept, prep and allergy rules, fasting rules, ingredients.
  - `log.ts`: the four-step log state, validation per step, the review page, and the finished log.
  - `leftovers.ts`: turns "food left, in halves, who left it" into how much each person ate.
  - `dishes.ts`: the AI options, Use these dishes, Choose your own, typed dishes, and the per-dish safety check.
  - `stock.ts`: jar levels (Finished, Almost gone, Low, Half, Full), other items, Bought today, and which items go to the grocery list.
  - `outbox.ts`: the offline queue: saved logs, retry, no duplicates.
  - `tags.ts`: quick tags and which ones go to the admin team.
  - `ports.ts`: `CookPort` (what the rules need from storage) and a fake for tests.
- `db/migrations/00NN_cook_app.sql` (the number follows the latest migration when built): `visit_logs` (one per meal, with the four steps),
  `leftover_entries`, `stock_levels`, `log_tags`, the safe visit read function, the accept and decline functions, and the safety re-check.
- Part 2 of each part: the screens and the Supabase adapter, after your keys exist. Next.js docs are read first (AGENTS.md).

## Acceptance criteria

### All parts: what a cook may see and do
- AC-COOK-01 A cook can read only their own jobs, their own accepted homes' visits and their own logs (row-level security test, repeating 002's for the new tables). A cook never reads `health_profiles`, `nutrition_targets` or `allergies` directly.
- AC-COOK-02 The visit screen gets its data from one database function, `cook_visit(meal)`, which returns names, fasting days, prep notes and the allergy **avoid list** (for example "no peanut", "no dairy"). It returns no condition, weight, height, severity score or note about a diagnosis, for any caller. An allergy written in the customer's own words is named only when it is a known allergen; otherwise the list says "another allergy (ask our team)" (test checks the returned keys and values with a medical household).
- AC-COOK-03 A switched-off or suspended cook (003 `is_active()`, 007) can read and write nothing, offline queue included: an upload from a switched-off cook is refused, and the cook sees a plain message.
- AC-COOK-04 Every log write checks that the meal belongs to a home the cook holds in `accepted` or `active` status today.

### A. Apply and sign in (FR-COOK-01, 11, 12, 29)
- AC-COOK-05 A new cook applies with name, area, areas they can travel to, years of cooking, languages, cuisines and special skills (including upvas), uploads documents, agrees to a background check, and sets weekly availability. Each field has a check; a missing required field is named.
- AC-COOK-06 The application is stored as a cook profile in `submitted`. Only the server creates a cook account (003 AC-AUTH-10); the applying person is never given the cook role by their own request.
- AC-COOK-07 The cook sees the application status as four steps: sent, documents checked, background check, approved. A rejection shows 007's plain message and the reason. The cook cannot change the status.
- AC-COOK-08 Sign-in is name and a 4-digit PIN (003). The sign-in screen offers Hindi, English and Marathi; the choice is saved on the cook's profile and applies at once. A forgotten PIN says "ask the admin team"; there is no self-service reset (003, 007 AC-ADM-19).
- AC-COOK-09 The app shows an offline banner whenever the phone has no connection. Screens already loaded keep working from what is on the phone; anything that needs the network says so.
- AC-COOK-10 The cook's profile shows verification status, skills, languages, homes today, meals this week and availability (FR-COOK-11). Rating and earnings are P2 and are not shown (see Out of scope).

### A. Jobs (FR-COOK-04, 13, 20)
- AC-COOK-11 The Jobs screen lists only requests an admin assigned to this cook, each with household number, area, number of people, meals a week, start date, visit times, special needs and pay per visit. A cook cannot browse, search or choose households.
- AC-COOK-12 The full address and the household's name are hidden on a job until it is accepted (003 and 002 AC-RLS-04, repeated here for the job card). Distance is shown only when both locations exist (the same rule as 007 AC-ADM-09).
- AC-COOK-13 Accept sets the assignment to `accepted` through 007's function. Decline needs one reason from a fixed list (not available those days, too far, already full, other) and returns the home to the admin queue. A job already accepted, declined or taken back by an admin cannot be answered again; the cook sees why.
- AC-COOK-14 The cook is notified of a new job request. A notification names the household number, not the family.

### B. Today (FR-COOK-22)
- AC-COOK-15 The Today screen lists today's visits by household name, home ID and member names. It shows no street, flat or map link on this screen.
- AC-COOK-16 The current meal of a visit shows a **Start** button. A meal that has not been started by the end of its time window is marked **Skipped (Time over)**, worked out from the clock in India (Asia/Kolkata), not typed. A skipped meal cannot be started later; an admin sees it on the board (007).
- AC-COOK-17 A member who fasts today is flagged on the visit card. The flag shows the member's name and "fasting", not why.
- AC-COOK-18 A meal the customer skipped (006) or a paused day does not appear as startable; it appears as "Skipped by the family" or not at all.

### B. The visit (FR-COOK-05, 14, 21)
- AC-COOK-19 The visit screen shows the household, the address and access notes (after accept only), the allergy avoid list, special-prep notes, the meals for the visit, the ingredient list and the recipe with quantities and portions per person. It shows no medical condition (AC-COOK-02).
- AC-COOK-20 On a fasting day it shows which person fasts and their upvas rules (rock salt, no grains, onion or garlic, separate utensils) from 001, and the ingredient list includes the upvas items (FR-COOK-21).
- AC-COOK-21 A recipe changed after the cook accepted shows "changed" on the visit. Re-accepting inside 24 hours of the slot is P2 (FR-COOK-09) and is not built here.
- AC-COOK-22 Start preparing records the start time in `meal_status_events` (append-only, 002). It cannot be started twice, or after Time over. The button is locked until the cook has accepted the home's allergy note, if there is one, and ticked the whole hygiene checklist. The ticks are kept on the phone only.

### C. The four-step log (FR-COOK-23 to 28)
- AC-COOK-23 Starting a meal opens a four-step log: Leftovers, New dishes, Stock, Notes, with a progress bar and a review page. The log is saved on the phone after every change, and again when the cook goes back or the app is closed.
- AC-COOK-24 **Step 1, leftovers.** The cook marks each dish from the previous meal that has food left, the amount in halves (half, one, one and a half and so on) and who left it, or taps **Nothing left**. One of the two is required before moving on.
- AC-COOK-25 The leftover answers are saved as how much each person ate (a fraction per person per dish), through `leftover_entries`. They are the input spec 009 turns into nutrition totals and the AI plan reads. Leftovers never lower a person's recorded calories until 009's confirmation rules say so.
- AC-COOK-26 **Step 2, new dishes.** The cook sees up to three AI options for this home. Each shows the dishes, what comes from leftovers, what to cook fresh, each person's plate, prep notes, how to cook, and per-person kcal, protein, carbs, fat, fibre and key nutrients. The options follow allergy and fasting rules and show no medical condition.
- AC-COOK-27 **Use these dishes** fills **Choose your own** with the option's dishes. In Choose your own the cook picks dish groups and kinds, sets an amount, marks who each dish is for from the household's members, can add a dish by typing its name, and can rate or refresh the AI suggestions. A refresh is limited to three a meal.
- AC-COOK-28 A dish the cook types by name that is not in the dish library is saved as the cook's own note, marked "not checked", and is **not** counted in nutrition. It still goes through the allergen check on its name and any ingredients the cook adds.
- AC-COOK-29 **Safety re-check.** Before a dish is saved for a person, 001's rules run on the dish and that person (allergens, diet, fasting, conditions) on the server. A dish that fails is refused with the plain reason for the cook ("contains peanut, which Asha avoids") and is kept out of the log; the reason never names a medical condition. A cook cannot override it. The check also runs when an offline log is uploaded.
- AC-COOK-30 **Step 3, stock.** For each ingredient the cook sets how full it is: Finished, Almost gone, Low, Half or Full. The cook can add other items and record **Bought today**. Low and Finished items are marked for the customer grocery list and the Pantry (those two screens are spec 011); here they are saved as stock levels with the meal.
- AC-COOK-31 **Step 4, notes.** The cook can record a voice note in Hindi, Marathi or English and correct the text by typing, and tick quick tags: Guest came, Someone unwell, Special request, Complaint. A note is optional; each step has a clear Skip where it is optional (steps 3 and 4).
- AC-COOK-32 **Someone unwell** and **Complaint** tags create a complaint in the admin queue (007 AC-ADM-28) at once, with the household, the cook and the meal. A complaint that mentions an allergy is high priority. These two tags are the only way a log creates an admin alert.
- AC-COOK-33 The review page summarises the four steps with **Edit** on each. **Submit** saves the log. A log is submitted once; a second submit for the same meal is refused.

### C. Offline save and upload (FR-COOK-23)
- AC-COOK-34 With no connection, **Submit** puts the log in the phone's outbox and shows "Saved on this phone". When the connection returns the outbox uploads on its own, oldest first, and the screen changes to "Saved".
- AC-COOK-35 Every log carries a client-made id. Uploading the same log twice (a retry after a dropped connection) creates one log, not two (test: send twice, count one).
- AC-COOK-36 An upload that fails for a reason that will not change (the meal no longer belongs to the cook, the cook is switched off, the meal was skipped) is kept on the phone, marked "not sent", and the cook is told what to do (call the admin team). It is never retried forever and never lost silently.
- AC-COOK-37 An upload that arrives after the visit date is accepted if the meal was started on the day (the start event exists) and was a meal the cook held; the log keeps both the time cooked and the time uploaded.

### C. Finishing a visit (FR-COOK-16)
- AC-COOK-38 **Finish visit** needs every meal of the visit to be logged or skipped. For each meal the cook confirms served, portions, and a clean kitchen; a photo and a note are optional.
- AC-COOK-39 Finishing sets each meal to `served` in `meal_status_events` and asks the customer to confirm the meal (the confirmation itself is spec 009). The photo is optional and stored privately (see Needs from you).
- AC-COOK-40 A finished visit cannot be edited by the cook. An admin correction goes through an audited function (007), not through the cook's screen.
- AC-COOK-41 (26 Dec 2026, the owner's decision) When a visit log or a stock check marks something finished, almost gone or low, the family gets one message naming it. Nothing is sent when nothing is low. An everyday name such as Rice is matched as in the saved stock.

## Out of scope (other specs)
- Hygiene checklist (FR-COOK-08), weekly availability calendar and leave (FR-COOK-07), workload calendar, earnings and payouts (FR-COOK-10, 18), ratings (FR-COOK-19), schedule screen (FR-COOK-17), recipe-change re-accept (FR-COOK-09), ingredient unavailable with substitute (FR-COOK-15): all P2 or spec 011. The design shows their screens; they are built after P1.
- The Pantry and the customer grocery list: spec 011. Here only the stock levels are saved.
- The customer's "did you eat it" confirmation, nutrition totals and the nutrition score: spec 009.
- Admin side of accept and decline, assignment and replacement: spec 007.
- Photo and voice storage rules beyond "private": decided with the storage settings in Needs from you.

## Needs from you
1. **Languages.** Hindi, Marathi and English text for every cook screen. I will write English and plain Hindi and Marathi drafts; a native speaker should check the Hindi and Marathi before launch.
2. **Voice notes.** Which speech-to-text service to use for Hindi, Marathi and English (the phone's own, or a service you pay for). The log works without it: the cook can just type.
3. **Supabase Storage** for documents, photos and voice notes: a private bucket, which I will write the rules for. Part 2 only.
4. **Pay per visit.** The number shown on a job card (FR-COOK-13). Until you give one, the card shows "to be set by the admin".
5. **Visit time windows.** How long after a meal's start the cook has before it becomes "Skipped (Time over)". Default below.
6. **Supabase keys** and the 003 settings, as before, before any part 2.

## Open questions (defaults used)
- **Time over.** A meal not started 60 minutes after its window ends is marked Skipped (Time over), the same as 007's no show.
- **Allergy avoid list for cooks.** 002 hides allergies from cooks (AC-RLS-03) and 003's follow-ups list "cooks cannot see allergens" as an open item. Default: the cook sees only an avoid list by name ("no peanut") through `cook_visit()`, never severity or conditions, because a cook who cannot see an allergy cannot avoid it. This changes what 002 exposes to cooks, so it needs your yes.
- **Leftovers and the customer app** (the SRS open question). Default: stored and used by the plan and nutrition (009) only; not shown to customers in 008.
- **Cook self-applies without a phone code?** Default: the cook signs in with a phone code to apply (003), and the server then creates the cook account in `submitted`. If no SMS provider exists yet, an admin can create the application for the cook by hand (007 already adds cooks).
- **Refresh limit.** Three AI refreshes a meal, so a cook cannot keep asking until an unsafe dish slips through; the safety check runs on every dish anyway.
- **Photo.** One optional photo per finished visit, kept private, shown to admins and the family only through the family link in spec 011.

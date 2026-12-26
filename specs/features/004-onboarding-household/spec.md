# 004 Onboarding and household
Status: Built (part 1: rules and database; part 2a: screens on an in-memory port). Part 2b (Supabase adapter, sign-in guard) waits for the project keys.
Covers: FR-CUS-02, FR-CUS-03, FR-CUS-14, FR-CUS-15, FR-CUS-16, FR-CUS-17, FR-CUS-18, FR-ADM-24, FR-ADM-25, NFR-01 (consent half),
NFR-03 (changes to health data), SAF-12 (typed allergies and conditions). Builds on 001 (`calculateTargets`, `requiresDietitianReview`),
002 (tables and row-level security), 003 (who is signed in) and 005 (`HouseholdDraft`, `checkInputs`).

## What this delivers
How a customer tells us who is in the household and what each person needs, so a safe plan can be made. Four steps (about you,
your day, food and health, tastes and kitchen), then a Household screen to add, edit and remove people, and the fasting days of each
person. Consent to store health data is asked once, recorded, and can be withdrawn. An admin can view and edit a home and its
members, with every look at health details written to the audit log.

The rules (what is required, what counts as complete, which changes apply at once) are pure TypeScript and tested now. The
screens and Supabase calls come in a second part, because they need your keys (see "Needs from you"). Same split as spec 003.

## Shape
- `lib/onboarding/` (pure TypeScript, no I/O):
  - `steps.ts`: what each of the four steps requires and the allowed ranges; `firstIncompleteStep(draft)`.
  - `member.ts`: a member's draft, age from date of birth, goal and pace mapping, children rules.
  - `allergens.ts`, `conditions.ts`: the pick-lists, and how a typed entry is handled (SAF-12).
  - `fasting.ts`: fasting schedule rules and the change cut-off.
  - `changes.ts`: which edits apply to upcoming meals at once and which from the next plan.
  - `to-household-draft.ts`: turns saved rows into spec 005's `HouseholdDraft`, so the planner uses exactly what was entered.
  - `ports.ts`: `OnboardingPort` (save step, save member, remove member, set consent, load household) and a fake for tests.
- `db/migrations/0008_onboarding.sql`: new columns, `consent_records`, `profile_changes`, audited admin write functions.
- Part 2, after your keys exist: the four screens, the Household screen and the Supabase implementation of the port, guarded by 003.
  (At build time I read `node_modules/next/dist/docs/` first.)

## Acceptance criteria
### The four steps (FR-CUS-14)
- AC-ONB-01 Step 1 (about you) needs sex, date of birth (or age in years), height 50 to 250 cm, weight 10 to 300 kg, a goal (lose, maintain, gain) and, for lose and gain, a pace. Target weight is optional and defaults to the current weight. Values outside the ranges are refused with a message naming the field.
- AC-ONB-02 Pace is chosen as Gentle, Steady or Faster and stored as kg per week: 0.25, 0.5 and 0.75. Faster is allowed and marks the person for extra care (001 already flags more than 0.5 kg a week for a dietitian).
- AC-ONB-03 Step 2 (your day) needs activity level, at least one meal wanted (breakfast, lunch, snack, dinner) and at least one cook visit window (morning, afternoon, evening, any time). Work type and exercise timing are optional. "Do you fast" leads to the fasting rules below.
- AC-ONB-04 Step 3 (food and health) needs a diet, an answer to the allergy question (a list, or "none") and an answer to the conditions question (a list, or "none"). "None" is an answer; leaving the question untouched is not. Medicines are optional.
- AC-ONB-05 Step 4 (tastes and kitchen) needs at least one cuisine. Dislikes, spice (default medium), oil (default low), weekly budget (default no limit) and equipment (default gas stove and pressure cooker) are optional, with the defaults 005 already uses.
- AC-ONB-06 Each step is saved when the customer presses Next. Closing the app and returning opens the first incomplete step with earlier answers filled in. Nothing is lost by going back.
- AC-ONB-07 "Create my plan" is available only when all four steps are complete for the account holder. Members with missing details do not block it; they are listed as "Needs details" and left out of the plan (005 `checkInputs` already does this).

### Consent and privacy (FR-CUS-02, NFR-01)
- AC-ONB-08 No health data (anything in `health_profiles` beyond name and relation, `allergies`, `food_preferences` linked to health, `nutrition_targets`) is saved before the customer has ticked "Use my health data to plan meals". Step 3 cannot be completed without it.
- AC-ONB-09 Each consent is a row in `consent_records` (person, text version, purpose, given at). The rows are append-only (same rule as `audit_log`). Withdrawing consent adds a "withdrawn" row; it does not edit the old one.
- AC-ONB-10 After consent is withdrawn the planner treats the person as having no consent: no plan is made and the Household screen shows "Consent needed". Existing data is kept until the customer deletes it (deletion itself is built later, see Out of scope).
- AC-ONB-11 A customer can see and change only their own household's data (002 already enforces this; the test is repeated here for the new write paths).

### Allergies and conditions (FR-CUS-02, SAF-12)
- AC-ONB-12 Picked allergies map to allergen tags the safety rules know (peanut, shellfish, dairy, gluten, soy, tree nut, sesame, and so on). Each has a severity (mild, moderate, severe; default moderate).
- AC-ONB-13 A typed allergy that matches no tag is saved with `typed = true` and `confirmed = false` and goes to the person's `unmappedAllergies`. The plan for that person is held until an admin maps it (001 and 005 already refuse such a plan). The customer is told "We will check this with you".
- AC-ONB-14 A typed condition that matches no listed condition goes to `unmapped_conditions` and flags the person for dietitian review (001 `requiresDietitianReview`).
- AC-ONB-15 Choosing pregnancy or breastfeeding sets the matching flag for that person and flags them for review. These two options are offered only where the person's sex and age make sense.

### Household members (FR-CUS-03, 17, 18)
- AC-ONB-16 A customer can add, edit and remove members. A member needs the same details as the account holder, plus a relation (spouse, child, parent, other). The account holder cannot be removed.
- AC-ONB-17 A member under 18 can only have the goal "healthy growth" (stored as such; the planner treats it as maintain). Weight loss and gain goals are refused for them. Every plan that includes a child is flagged for dietitian review (001 does this already).
- AC-ONB-37 Weight is 10 to 300 kg. A child under 2 may weigh from 2 kg, since many babies weigh less than 10. A person whose age is not known keeps the 10 kg minimum. A child who has turned 2 keeps a saved lower weight until the weight or date of birth is changed, so other details can still be saved. The form and the database both check it.
- AC-ONB-38 Adding or editing a person asks for a date of birth. It is required for anyone under 18, because a typed age never goes up; an adult may give an age instead. The date wins over a typed age, and only one of the two is kept. For someone with a saved date, typing a different age replaces the date; the same age keeps it. A child saved earlier with only an age keeps it until they are next edited.
- AC-ONB-39 A person under 18 who has only a typed age is marked "Add date of birth" on the Household screen and, in the app, on their own page; the mark opens their form. It is a reminder: their status and plans do not change. It is not shown without consent.
- AC-ONB-40 The admin's member form follows AC-ONB-38: staff cannot save a person under 18 without a date of birth. A person with no age at all counts as under 18 when they are the customer's child or their goal is healthy growth. The form shows an age that is on record without a date. A saved date can be changed but not emptied, and saving a date drops the old typed age. The form and the database both check it.
- AC-ONB-18 Each member has meals eaten at home per slot and a packed-lunch flag (`member_meals`). Default: eats all wanted meals at home.
- AC-ONB-19 The Household screen lists every member with calorie and protein target, plan status, diet, allergies, conditions, fasting days and who eats which meal. A member with missing required details shows "Needs details" with the first thing to fix, and is not planned (AC-ONB-07).
- AC-ONB-20 Targets are calculated with 001 (`calculateTargets`) when a person becomes complete and again whenever a field that affects them changes. Each target row records the engine version, so old plans keep the numbers they were made with.
- AC-ONB-21 Removing a member removes their data after the customer confirms. Upcoming meals that included them are marked for re-planning; meals already served and their logs are kept as household history with the person shown as "removed member".

### Fasting (FR-CUS-16)
- AC-ONB-22 Fasting is set per person. The options are: a date, the next upcoming date from the fasting calendar, a repeating weekday, or festivals. The customer picks "upvas food only" or "fruits and milk only", and whether rock salt is used.
- AC-ONB-23 A change to a fasting day closes at a cut-off time the day before. A change after the cut-off applies from the next occurrence; the Household screen says so. Other people eat as planned.
- AC-ONB-24 A fasting plan for a person with a medical condition or for a child is marked for dietitian review (001). The customer sees "A dietitian will check this".
- AC-ONB-25 The fasting calendar (Ekadashi, Navratri and similar dates) comes from a table the admin maintains, not from the customer. Without an entry for a festival, the customer can still pick a date by hand.

### Changes after onboarding (FR-CUS-15)
- AC-ONB-26 A change to allergies, conditions, medicines, pregnancy or breastfeeding applies to upcoming meals at once: every draft or validated plan for that person is marked for re-validation, and a confirmed plan is flagged for the admin to look at. Any other change applies from the next plan.
- AC-ONB-27 Every change to a health field is written to `profile_changes` (person, field, old and new value kind, when, by whom). The log is append-only. It holds no health values in the clear; it records that a field changed and which kind of change it was. (Reading values still goes through the audited function from 002.)
- AC-ONB-28 After the first week the app may ask short follow-up questions. The questions and their schedule are not part of this spec (see Out of scope).

### Admin: home and member (FR-ADM-24, 25)
- AC-ONB-29 An admin with the right to manage customers can add or edit a home (name, flat, WhatsApp number, members, meals, food rules, favourite dishes, dishes to avoid, notes for the planner, and whether AI menus need approval) and a member (name, date of birth, sex, height, weight, activity, body goal, diet, medical issues, allergies, fasting). Operations and super admin may edit; support may view the home but not health details.
- AC-ONB-30 An admin's view of a member's health details goes through the audited function from 002 and needs a reason. An admin's edit of health fields also needs a reason and is written to `audit_log` and `profile_changes`.
- AC-ONB-31 An admin cannot record consent on a customer's behalf. If consent is missing, the admin screen says so and the member cannot be planned.
- AC-ONB-32 The WhatsApp number follows the same Indian mobile rule as 003 (`+91` and 10 digits). A home may have no WhatsApp number (the message then goes in the app, FR-ADM-24).

### Screens (part 2, tested with the fake port)
- AC-ONB-33 Screens match the design in `reference/design-screens.md` (screens 21 to 24 and the Household and Profile screens): four steps with a progress indicator, Back and Next, and a plain error under each refused field.
- AC-ONB-34 The screens work on a small phone and with a keyboard only; every field has a label and every error is announced to a screen reader.
- AC-ONB-41 A new account that has chosen no meals sees "Tell us about your household" on Home, and the start-date screen sends it to the first unfinished step. If making a plan answers that details are missing, the screen has a button to the steps.
- AC-ONB-42 Height is chosen from a dropdown that lists every height from 50 to 250 cm as "180 cm = 5 ft 11 in". It opens at the saved height, or at a usual one for the age; nothing is chosen until a row is tapped.
- AC-ONB-43 A person's date of birth is picked on a calendar (year, month, day). Their age in years and months is then worked out for today and cannot be typed.
- AC-ONB-44 Cuisines offer "Not sure", which stands alone and lets the planner use any cuisine.
- AC-ONB-45 Which day, which festivals, how long, what they eat and rock salt are asked only when the person fasts that way. A weekly fast with no day, or a festival fast with no festival, is refused with a message.
- AC-ONB-46 A person added from the last sign-up step goes back to that step after saving, where they show in the list.

## Out of scope (other specs)
- The weekly plan itself and its review screen (006). Here: the inputs and the rule that a plan waits for them.
- Export and deletion of all data (NFR-01), the "who looked at my data" view and consent for photos: a later "privacy" spec (also listed in 003's follow-ups).
- Follow-up questions after the first week, and learning from them.
- The admin Home page layout beyond the fields above (007).
- Grocery list, family link and WhatsApp messages (011).

## Needs from you
1. **Consent wording.** The text the customer ticks (and its version number). I will use a plain placeholder; the real text should be checked by whoever advises you on the DPDP Act.
2. **Supabase keys** in `.env.local`, and the 003 settings (Confirm email on, `mymeal` exposed), before part 2.
3. **Fasting calendar data** for the first year (Ekadashi, Navratri and so on), or a source you trust. Until then dates are picked by hand.

## Open questions (defaults used)
- Sex: the design offers Female, Male, Other and Prefer not to say, but the calorie formula in 001 has only two values and the database allows only `female` and `male`. Default: ask "Sex used for calorie calculation" with two choices and let the customer also say how they describe themselves in free text (not stored as health data). Say if you want something else.
- Diet "Both veg and non-veg" is stored as non-vegetarian (a non-veg plan with veg days is a food rule, not a diet).
- Fasting change cut-off time: the SRS leaves it as a placeholder. Default 6 pm the day before.
- Pace numbers: 0.25, 0.5 and 0.75 kg a week for Gentle, Steady and Faster; Faster means a dietitian review (follows 001).
- Age limits: accounts for people under 18 are managed by an adult account holder. Account holders must be 18 or older. Default as stated.
- Children and "healthy growth" goal: 001 treats under 18 as a medical flag; the calorie formula for children is not tuned. A dietitian reviews every child plan, so this is safe, but the numbers may need your dietitian's input before launch.
- Where the cook-visit window is stored: `food_preferences.visit_windows` (already in the schema).


## Part 2a notes (screens)
These web screens were removed on 25 December 2026: customers use the Customer app (spec 012). The notes are kept for the reasons behind the rules.

Built in `components/onboarding/` and `app/(customer)/`, on `lib/onboarding/dev-context.ts` (in-memory, refuses to run in production, to be replaced by the Supabase adapter and the signed-in household in 2b). The rules for what a form means live in `lib/onboarding/form.ts` and `submit.ts`, not in the screens.

Where the screens differ from the design, and why:
- **Consent is asked on step 1**, not only on step 3. Step 1 already stores height and weight, and AC-ONB-08 forbids saving health data before consent. Step 3 shows the same tick.
- **Add a person is one page**, not two steps. Saving half a person would leave them in the list as "Needs details".
- **"Your work" and "When do you exercise" are not asked.** AC-ONB-03 makes them optional and there is nowhere to store them yet.
- **Sex is two choices** (the open question above). The activity list has five levels, the design shows four.
- **A child's targets are not shown** ("A dietitian will set this"), following the follow-up about adult formulas for children.
- **A person with a typed allergy shows "Allergy check pending"**, since the planner holds their plan (AC-ONB-13).
- "Create my plan" links to `/plan`, which spec 006 builds.

Not yet checked: the screens on a real phone, with a screen reader and without scripts. Styling works in both webpack and Turbopack modes through `postcss.config.mjs` and `@tailwindcss/postcss`.

## Review follow-ups
Three ECC reviews (TypeScript, database, healthcare) ran on part 1.

Fixed: prototype-key lookups; health data reaching the planner without consent; allowlist and shape checks for saved answers; customers confirming their own typed allergy (now clinical staff only, from a fixed tag list, migration 0009); home notes visible to cooks, support and ai_quality (moved to `household_preferences`); consent and withdrawal logging; server-set evidence timestamps; range and age checks.

Deferred, each needing a decision or later work:
- Medicines are collected but not used by the planner; they should send the plan to a dietitian.
- DPDP consent for other adults and for minors (guardian) needs legal review; the consent text `v0-placeholder` must not ship.
- Under 2 is not planned (005 AC-AI-30). From 2, children's targets have their own minimum (001 AC-TGT-06) and stay hidden until a dietitian confirms.
- "Lose" or "Faster" while pregnant or breastfeeding is not refused; fast weight gain is not flagged.
- Festival fasts are dropped until the planner reads `fasting_calendar`.
- Lost updates and the consent race need the part-2 adapter (one transaction, version column, change log in the same transaction).
- Customers can still forge `profile_changes` rows; admin editing of allergies, conditions and fasting is not built.
- Withdrawing consent does not yet stop existing plans or cook views (specs 006, 008).
- Retention and erasure plan for append-only rows; legacy `consent_at` columns.

## Part 2b: Supabase adapter (draft)
The onboarding adapter is specified together with the plan-review one in `specs/features/006-plan-review/spec.md`, section "Part 2b: Supabase adapters" (AC-ONB-35, AC-ONB-36). It needs the same approval.

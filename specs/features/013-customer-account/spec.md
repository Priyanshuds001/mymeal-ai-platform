# 013 Customer account: profile, my plan, notifications, help and privacy
Status: Approved (22 Dec 2026, by the product owner's instruction to build every customer screen in the design file; every open question uses the stated default).
Covers: FR-CUS-11, 12, 13, 16 (the screens), FR-CUS-08, 09 (P2), the confirmation dialog for deleting an account (SRS 11.1, P1), NFR-01 (export and delete), and the Profile, My plan, Notifications, Fasting day, Weekly plan with an upvas day, Help and support, Raise a complaint and Privacy and data screens.
Builds on 003 (sign-in, roles), 004 (onboarding, household, fasting and consent rules, which already exist), 006 (the plan and the dietitian gate), 007 (cook assignment, `change_requests`, the complaints queue), 009 (rating comments that raise a complaint), 010 (subscription screens linked from Profile) and 012 (native Customer app).
Not covered: groceries, the Pantry and unavailable items (011), the AI assistant and photo questions (P3), the monthly plan view (P2, FR-AI-06).

## What this delivers
The "everything else" a customer needs around the plan: one **Profile** hub that reaches every setting, a **My plan** page that shows the plan, its targets and the assigned cook and lets the customer ask for a different cook, a **Notifications** list that opens the right screen, the **Fasting day** screens, and, as part B (P2), **Help and support**, **Raise a complaint** and **Privacy and data** with export and delete.

Most of the rules already exist (004 fasting and consent, 007 change requests and complaints, 006 re-review when health data changes). This spec is mostly screens and a few small additions to the database, and it keeps one rule from all of them: **the customer can change their own details at any time, but a change that touches health data goes back through the safety rules** (the dietitian gate, consent, re-checking of meals), exactly as in 004 and 006.

Built in two parts: **A (P1)** Profile, My plan, change request, Notifications, Fasting day, person profile; **B (P2)** Help, complaints, Privacy and data.

## Shape
- `lib/account/` (pure TypeScript, no I/O, tested first):
  - `profile.ts`: the sections of Profile and what each one links to; which edits need the dietitian gate (adding a medical condition, pregnancy or breastfeeding, an unmapped allergy) and the sentence the customer sees.
  - `my-plan.ts`: the plan card (name, targets from 001, inclusions, assigned cook after accept) and the cook-change request rules.
  - `notifications.ts`: the allowed kinds, their screen targets and grouping (Today, Yesterday, Earlier).
  - `fasting.ts` (screen-side helpers over 004's rules): next upcoming fasting date, repeat a weekday, the two fasting types, the upvas preview.
  - `help.ts` (part B): categories to complaint types, priority, ticket status words.
  - `privacy.ts` (part B): consent switches, the export request, the delete request and its waiting period.
  - `ports.ts`: `AccountPort` and a fake for tests.
- `db/migrations/NNNN_account.sql` (next free number when built): `notifications.kind` and `notifications.target` (a fixed list, never a free link), `complaints.meal_id` and `complaints.photo_path`, `data_requests` (export and delete, with status and dates), audited functions.
- Screens (native Customer app, in the design's boards): Profile (user icon at the top of the main screens), My plan, Notifications, Fasting day, Weekly plan with an upvas day, Person profile; part B adds Help and support, Raise a complaint, Privacy and data and the delete dialog.

## Acceptance criteria
### A. Profile (FR-CUS-11)
- AC-ACC-01 A user icon at the top of Home, Today's meals, Weekly plan and Household opens **Profile**. It shows the signed-in person's name and household and has sections: **You** (identity, body data, goal), **Food and health** (diet, allergies, medical conditions, medicines), **Tastes and kitchen**, **Household members**, **Address**, **Consent**, and links to Subscription, Pause service, Skip meals, Rating, Complaints, Help, History and Privacy.
- AC-ACC-02 Each section edits through the same shared rules and server functions as onboarding (004), not a second copy. A refusal is shown next to the field in plain words, as in onboarding.
- AC-ACC-03 **Adding a medical condition, pregnancy or breastfeeding, or an allergy the system cannot map, sends the plan to dietitian review** (FR-CUS-11, 006). Before saving, the screen says so ("A person will check this before your plan is confirmed"). Meals checked before the change are re-checked (006 AC-PLN-17); the customer is told which weeks are affected.
- AC-ACC-04 The **address** is edited here and stored in the protected address table (002 AC-RLS-04). A cook sees it only after they have accepted the home (007 AC-ADM-13).
- AC-ACC-05 Every Profile and Household edit is one change: it saves fully or not at all, and a double tap saves once. A failed save shows a plain message and keeps what the customer typed.
- AC-ACC-06 Removing a person (Person profile) asks to confirm, states that their data is removed and upcoming meals are re-planned, and follows 004 AC-ONB-16 and 21. The account holder cannot be removed here (account deletion is part B).

### A. My plan and asking for a different cook (FR-CUS-12, FR-CUS-13)
- AC-ACC-07 **My plan** shows the plan name, the daily calorie and protein targets for each person (from 001, not typed anywhere), what the plan includes (meals a day, people, visit times, the week's status), and the assigned cook (name and visit times) **only after the cook has accepted** (007 AC-ADM-13). Before that it says "Our team is assigning your cook."
- AC-ACC-08 The plan name is chosen from a small table keyed by the person's goal (for example lose weight, "Lean and Green") and has no effect on safety or targets. A household with several goals shows "Household plan".
- AC-ACC-09 **Request a cook change** asks for a reason (required, 10 to 500 characters) and creates a `change_requests` row. There can be one open request per household; a second is refused with "You already have a request open". The customer cannot choose a cook, browse cooks or see other cooks (product decision, SRS 2.2).
- AC-ACC-10 The admin's decision (007 AC-ADM-17) is shown on My plan and as a notification: approved ("We are finding you a new cook") or declined, with the reason in plain words. The old cook stays until the replacement is accepted.
- AC-ACC-11 The customer is notified when a cook is assigned, when the cook accepts, and when the cook changes (FR-CUS-13). These are the rows 007 already writes (0013); this spec adds how they are shown.

### A. Notifications (FR-CUS-13)
- AC-ACC-12 **Notifications** lists the customer's notices newest first, grouped Today, Yesterday and Earlier, with a time, and **Mark all read**. Each has a kind (cook, meal, plan, nutrition, payment) and opens the related screen (My plan, Today's meals, Weekly plan, Nutrition, Subscription). A notice whose screen does not exist yet opens nothing and is not shown as a link.
- AC-ACC-13 The target of a notification comes from a **fixed list** in the database (`notifications.target`), never from free text, so a notice cannot send the app to an arbitrary link or screen.
- AC-ACC-14 A notice never contains a health detail, allergy, condition or a rating comment. The texts are written from a fixed list with the person's first name only where needed. This is the same rule as push (012 AC-NAT-14) so in-app and push never differ.
- AC-ACC-15 Only the owner reads their notices and marks them read (002 row-level security, repeated). The unread count on the bell never includes another user's notices.

### A. Fasting day (FR-CUS-16)
- AC-ACC-16 **Fasting day** (from the Weekly plan or a person's profile) lets the customer pick a date, use the **next upcoming fasting date** or **repeat a weekday**, and choose **upvas food only** or **fruits and milk only**, with an upvas-day preview of the dishes. It saves through 004's fasting rules, which already refuse a combination that would break a person's diet or allergy.
- AC-ACC-17 On the Weekly plan, a fasting day shows an **Upvas** mark on the day chip, the note "Upvas food only, rock salt, no grains, onion or garlic. Your cook is told.", **Edit** and **Remove fasting day** (FR-CUS-16). Removing a fast changes the plan back through 006's swap rules, not by editing meals directly.
- AC-ACC-18 A child or a person with a medical flag can still fast only if 004's rules allow it; if not, the choice is shown as unavailable with the plain reason, never hidden silently.

### B. Help and complaints (P2, FR-CUS-08)
- AC-ACC-19 **Help and support** shows the topics Late or missed meal, Quality or portion, Billing and Allergy concern, a search over a small help list, **My tickets** with number and status (New, In review, Closed) and **Raise a complaint**. Starting a chat is P3 and not shown.
- AC-ACC-20 **Raise a complaint** asks for a category (Late meal, Quality, Portion, Hygiene, Allergy, Other), which meal, what happened, and optionally a photo. Categories map to the complaint types 007 already has: Late meal to `late_or_missed`, Quality and Portion to `food_quality`, Hygiene to `cook_behaviour`, Allergy to `allergy_safety`, Billing to `billing`, Other to `other`.
- AC-ACC-21 An **Allergy** complaint, or any complaint whose text names a listed allergen or reaction, is `safety` priority, appears in the safety log at once (007 AC-ADM-28), and shows "Get medical help first, then tell us. Allergy reports are handled right away."
- AC-ACC-22 A photo is attached only if the customer has given the **meal photos** consent (AC-ACC-25); without it the photo button explains why and the complaint can still be sent. Photos are stored privately and only the admin team can open them.
- AC-ACC-23 The customer sees only their own tickets and their status; internal notes from staff (007) are never shown.

### B. Privacy and data (P2, FR-CUS-09, NFR-01)
- AC-ACC-24 **Privacy and data** shows what is stored in plain words (profile and household, health and diet details, meal plans, what the customer confirmed eating, photos, invoices) and that staff access to health data is logged.
- AC-ACC-25 Three consent switches: **Use my health data** (needed to plan meals), **Keep my meal photos**, **Share allergy notes with my cook**. Each change is a new append-only consent record (004). Turning off health data follows 004 AC-ONB-10: no new plan, "Consent needed" on Household, existing data kept until deletion.
- AC-ACC-26 **Share allergy notes with my cook** controls only the free-text notes. The **avoid list** (the allergens and the diet the cook must follow) is always shown to the assigned cook, because the cook's safety work depends on it (008 AC-COOK-19), and the screen says so.
- AC-ACC-27 **Export my data** creates a request; a file with the owner's own data (profile, household, plans, confirmations, ratings, invoices as records) is made and the customer is told when it is ready. The file contains no other household's data and no staff notes. The time promised on the screen matches what the system does.
- AC-ACC-28 **Delete my data and account** opens a confirmation dialog stating what happens: the subscription ends, the cook is told, data is removed after the waiting period, and this cannot be undone after it. It needs a second step and the customer's sign-in to be recent. Closing the dialog changes nothing.
- AC-ACC-29 After a delete request the account is signed out everywhere and cannot sign in, the household stops being scheduled, and a **waiting period** (default 14 days) lets the customer cancel the request by signing in again. After it, personal and health data are erased; records the law requires (invoices and payments) are kept without health data. The erase is audited (who requested, when, what kinds were removed).
- AC-ACC-30 Meal and health data deleted here also leaves backups and exports on the normal schedule; the screen does not claim instant erasure everywhere.

### Screens and quality
- AC-ACC-31 The screens match the design file (Profile, Notifications, Fasting day, Weekly plan with an upvas day, Help and support, Raise a complaint, Privacy and data) and work at 375 px wide with screen-reader labels and large text (012 AC-NAT-10).
- AC-ACC-32 A slow or failed action shows a plain message and changes nothing; a double tap acts once.

## Out of scope (other specs)
- Groceries, Pantry, unavailable items and the family page (011). The AI assistant, photo questions and chat (P3). The monthly calendar (FR-AI-06, P2).
- Sending notices by WhatsApp, SMS or push (012-D). This spec writes and shows the in-app notices.
- Subscription, payment and cancel (010). Rating (009).
- Adult household members signing in on their own phone.

## Needs from you
1. **Delete and export policy** (part B): the waiting period (default 14 days), how long invoices must be kept, and what the Data Protection Act requires. The SRS (NFR-10) says to review this against Indian data-protection law before launch.
2. **An email sender** for the export-ready message (any provider you choose; keys go in `.env.local` by you).
3. **Plan names** for each goal (the design shows "Lean and Green"; a short list is enough).
4. A **short help list** (topics and answers) for the Help screen.

## Open questions (defaults used)
- **Who sees "Share allergy notes":** the switch covers free-text notes only; the allergen avoid list is always shared for the cook's safety (AC-ACC-26). Say if you want it stricter.
- **Delete waiting period:** 14 days, cancellable.
- **Hygiene** has no complaint type of its own in 007 and maps to `cook_behaviour`; a separate type can be added.
- **Cook change request:** one open request at a time and a reason of at least 10 characters; no limit on requests per month.
- **Notification kinds** are the five in the design; an "offers" kind is not included.

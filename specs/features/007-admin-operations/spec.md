# 007 Admin operations
Status: Approved, parts A, B and C built (rules and database; screens and adapter wait for your keys) (build it; every open question uses the stated default, including the new `reveal_health` action for operations, which changes 003's matrix). Built in the order A, B, C; each part is rules and database first, screens after your keys exist.
Covers: FR-ADM-01, 02, 04, 09, 10, 11, 14, 15, 17, 19, 22, 24 to 28 (the screens for 24 and 25 on top of 004's rules), FR-COOK-02, FR-COOK-03,
FR-COOK-04 (the decline half, from the admin's side). Builds on 002 (tables, row-level security, audit log), 003 (`can()`, staff invites, cook
PIN functions), 004 (home and member write functions) and 006 (plans waiting for review). FR-ADM-18 (AI monitoring) is built in 006; here it is
only linked from the board.

## What this delivers
The staff side of running homes: approving cooks, choosing which cook goes to which home, seeing the day at a glance, looking up a customer
without exposing health details, working through complaints, and reading the safety and audit logs. The product rule behind all of it is that
**people decide, the system does not rank**: the admin chooses the cook, and nothing here scores, sorts by quality or auto-picks a cook
(FR-ADM-10, FR-COOK-02).

This is the largest spec so far, so it is built in three parts, each with its own tests and review:
- **A. Cooks and assignments:** verification, directory, assign / accept / decline / replace, schedule, cook management (FR-ADM-01, 02, 10, 11, 27, 28, FR-COOK-02/03).
- **B. Oversight:** today board, customers and household profile, complaints, safety and audit logs (FR-ADM-04, 09, 14, 15, 17, 19).
- **C. Team and homes:** team and roles screen, Home page and member screens on 004's rules (FR-ADM-22, 24, 25, 26 minus the family link).

## Shape
- `lib/admin/` (pure TypeScript, no I/O, tested first):
  - `verification.ts`: the cook verification steps and who may move them.
  - `directory.ts`: filters for the cook directory. Sorted by name, never by a score.
  - `assignment.ts`: the assignment life cycle, clash detection, replacement.
  - `schedule.ts`: the week calendar for homes and meals, and single-day changes.
  - `board.ts`: builds the Operations today board from visits, cooks, assignments and alerts.
  - `customers.ts`: search, filter, household profile summary with health hidden until revealed.
  - `complaints.ts`: types, priority order, time left, the actions an admin can take.
  - `ports.ts`: `AdminPort` (what the rules need from storage) and a fake for tests.
- `db/migrations/0013_admin.sql` (the number follows the latest migration when built): `end_date` and `meals` on `assignments`; `assignment_overrides`
  (one cook for one day); `cook_reviews` (who decided what, when, why); `complaints`; the audited admin functions below.
- Part 2 of each part: the screens and the Supabase adapter, after your keys exist (same split as 003, 004 and 006). Next.js docs are read first.

## Acceptance criteria
### Roles and audit (all parts)
- AC-ADM-01 Every admin function checks the caller's role in the database with `mymeal.can()`, not only in the screen. New actions are added to 003's matrix and to its test: `review_cooks`, `manage_complaints`, `view_safety_log`, `view_audit_log`.
- AC-ADM-02 Every change an admin makes (verification, assignment, replacement, complaint action, pause, cook off or delete, PIN reset) writes an `audit_log` row with who, role, what and, where the action needs one, the reason. Rows hold no health details.
- AC-ADM-03 A deactivated admin (003 `is_active()`) can do nothing, in the screen or in the database.

### A. Cook verification (FR-ADM-01)
- AC-ADM-04 A cook application moves `submitted` to `documents_checked` to `background_check` to `approved`, or to `rejected` from any step. Steps cannot be skipped or run backwards; a rejected application can be reopened to `submitted` only by a super admin, with a reason.
- AC-ADM-05 Approving needs the documents checked and the background check recorded. Rejecting needs a reason, kept in `cook_reviews` and shown to the cook as a plain message.
- AC-ADM-06 Cook documents are visible to operations and super admin only. Support, AI quality and other cooks cannot read them (row-level security test).
- AC-ADM-07 Only an approved cook can be assigned or appear as available. An approved cook who is turned off (AC-ADM-20) cannot sign in and cannot be assigned; their logs stay.

### A. Cook directory (FR-COOK-02, FR-ADM-10)
- AC-ADM-08 The directory lists cooks and filters by area, skills (including allergy-aware, diabetes-friendly, Jain), free visits, workload and availability. The list order is by name. No function in `lib/admin` returns a score, rank or "best match" (a test searches the exports for this).
- AC-ADM-09 Each row shows area, homes today, availability and skills. Distance is shown only when both the cook and the home have a location; until the service-area settings exist (FR-ADM-21, P2) it is left out, not guessed.
- AC-ADM-10 A customer never sees the directory: they see only the cook assigned to them (row-level security test from 002 repeated for the new tables).

### A. Assign, accept, decline, replace (FR-ADM-02, 10, 11, FR-COOK-03/04)
- AC-ADM-11 The Assign a cook screen shows the home's needs (area, people, meals a week, visit times, allergy and diet requirements) beside the directory. The admin chooses the home, ticks the meals and sets from and until dates.
- AC-ADM-12 The status path is `needs_assignment`, `requested`, `accepted`, `active`, then `completed`, `paused` or `cancelled`. Only these steps are allowed; an illegal step is refused with a message.
- AC-ADM-13 Assigning sets `requested` and asks the cook to accept. The home is told who is coming only when the cook accepts. A decline returns the home to `needs_assignment` and shows it in the queue with the reason. Assigning a cook for some days leaves the home's other days waiting for a cook.
- AC-ADM-14 Clashes are warned about, before saving: the cook already has a home at that time, the home already has a cook for those meals and dates, the cook is on leave, or the visit is outside the cook's availability or areas. A warning can be overridden by an admin who gives a reason; the override is logged. A cook who is not approved is refused, not warned. Bookings of one cook are checked one at a time, so two staff members cannot book the same hour at the same moment. Covering another home for that day counts as a clash, and a cook cannot accept a second home at the same time unless staff allowed it with a reason. A paused home keeps its cook and the hour: giving that hour to another home, or a second cook to the paused home, is a clash too, until the service is cancelled. Every screen that books a cook (a new cook, a replacement, one day, or leave cover) shows the clash with a place for the reason. The reason counts only for the cook it was given for.
- AC-ADM-15 Replacing a cook keeps the home's plan and history, ends the old assignment on a date, and starts a new `requested` one. Visits already logged stay with the old cook.
- AC-ADM-16 An admin can change the cook for a single day (an `assignment_overrides` row) without changing the assignment. The override shows on the schedule and the cook's job list.
- AC-ADM-17 A customer's request for a different cook (`change_requests`) shows in the queue and on the board. An admin approves or declines with a reason; the customer is told the result.
- AC-ADM-18 The schedule shows a week of every home and meal with the cook and whether the meal is logged, missed or upcoming. Moving between weeks and opening the meal log work. Empty meals show Assign. All assignments lists every home and meal with its cook and end date.

### A. Cook management (FR-ADM-27)
- AC-ADM-19 An admin adds a cook with a name and a 4-digit PIN using 003's functions (bcrypt, lockout). The PIN is shown once and never stored in the clear. Reset PIN uses 003's reset and is audit-logged.
- AC-ADM-20 Turning a cook off stops sign-in and keeps their logs. Deleting a cook first lists their upcoming meals and needs a replacement picked for each; only then are they removed from the schedule.
- AC-ADM-21 "Stop after today" ends the cook's assignments after today and puts those homes in the queue. "Change where a cook cooks" edits their areas. A cook's photo and special-dish list (the dishes the planner may suggest) are saved with the cook.

### B. Today board (FR-ADM-14)
- AC-ADM-22 The board shows, for today: visits and their status (upcoming, logged, late, no show), cooks on shift, open assignments, cook change requests, visits without a cook, plans waiting for review, and live alerts. Each item links to the screen that acts on it.
- AC-ADM-23 Late and no show are worked out from times, not typed: a visit is late when it has not started a set number of minutes after its start time, and a no show when it has not started by a later limit (defaults below). A visit whose cook has not accepted yet is neither: it shows as waiting for a reply. Nor is a meal with no dish in a confirmed week: it shows as nothing planned. Nor is a meal that was on hold for a safety check when the cook was due: it shows as on hold. What was planned is judged at the visit time, so a week sent back for review later keeps the visits missed before that. The board shows the counts and the time of the last refresh.
- AC-ADM-24 Allergy and safety alerts are always first, above everything else on the board.

### B. Customers (FR-ADM-09, 15)
- AC-ADM-25 An admin with `view_customers` can search and filter all customers and open a household profile: plan, people, cook, issues, meals confirmed, nutrition score. Pause and cancel service work from here and are audit-logged.
- AC-ADM-26 Health details stay hidden on the profile. Revealing them needs a reason and goes through 002's audited `read_health_profile`; the reveal and the reason are written to the audit log. Support cannot reveal at all (see the open question about the permission matrix).
- AC-ADM-27 Revealed health details disappear when the admin leaves the page; they are never put in a URL, a log line or a notification.

### B. Complaints (FR-ADM-17)
- AC-ADM-28 A `complaints` table holds type, priority, household, cook (optional), opened at, due at, status and notes. Allergy and safety reports have the highest priority and sit first; the screen shows the time left.
- AC-ADM-29 An admin can call the household (the number is shown, no call is placed), add the report to the safety log, suspend the cook pending review, and close the complaint with a note. Refund is shown as "not available yet" until payments exist (FR-ADM-16 is deferred).
- AC-ADM-30 Suspending a cook pending review takes them off new assignments and flags their upcoming visits for replacement, the same as AC-ADM-20, but reversible by an admin with a reason.

### B. Safety and audit logs (FR-ADM-04, 19)
- AC-ADM-31 The safety log lists every rule-engine block (`validation_log`, outcome blocked or escalated) with rule, plan, ingredient and time, and every complaint added to it. The audit log lists who, role, customer, reason and time for each health-data access.
- AC-ADM-32 Both logs are read-only: there is no update or delete for any role (002 already enforces it; the test is repeated for the new admin views). Filters and paging do not change the entries.
- AC-ADM-33 Who may open them: the safety log for super admin and AI quality; the audit log for super admin only. An audit row never contains health values.

### C. Team and roles (FR-ADM-22)
- AC-ADM-34 The Admin team and roles screen invites staff (003's invite flow, for confirmed emails), changes a role, and deactivates a person. The roles are the four admin roles and the dietitian, who only reviews plans. Only a super admin can do this, and the last active super admin cannot be removed or deactivated (003's trigger).
- AC-ADM-35 The screen shows what each role can do from 003's matrix. Permissions are fixed in code and tested, not edited in the screen (see the open question).

### C. Home and member screens (FR-ADM-24, 25, 26)
- AC-ADM-36 The Home page shows flat, consent state, WhatsApp number, food rules, members (age, height, weight, BMI, medical issues, allergies, fasting) and who cooks each meal. Health fields follow AC-ADM-26.
- AC-ADM-37 Add or edit a home and add or edit a member use 004's audited write functions and rules (AC-ONB-29 to 32). An admin cannot record consent for a customer. Without consent the member shows "Consent needed" and is not planned.
- AC-ADM-38 Delete home stops the service and cancels future visits. The customer cannot put those meals back. The home is marked "Deleted", is not listed as waiting for a cook and cannot be given one, unless the customer starts a plan again. Erase all data removes everything about the home, takes the cook off the schedule and needs the admin to type the home name; the erase is audit-logged without health details. Erase is built only after the privacy spec defines retention (see Out of scope); until then the button is shown as "not available yet".
- AC-ADM-39 When no safe plan can be made for a home, Overview and Operations today list it as urgent, with its code, until it has a newer plan. It leaves the list after 30 days, or when the home is deleted or erased. The safety log names the home too.
- AC-ADM-40 A home that signed up by itself takes the account holder's name ("Meera Joshi's home") once they give it, so staff can tell homes apart. A name staff typed is never changed.
- AC-ADM-41 A clash can be saved past only with a reason, and "Save anyway" asks for it when it is blank. Schedule offers Assign for today and later only.

## Out of scope (other specs)
- Cook earnings, payouts, leave and replacement for leave (FR-ADM-12/13, P2), analytics (FR-ADM-06/07, P2/P3), food-safety scores (FR-ADM-08, P2), AI configuration (FR-ADM-20), service areas and pricing settings (FR-ADM-21): all P2, after P1.
- AI monitoring and the plan review screen: built in 006; the board only links to them.
- Family link and the WhatsApp message to homes (FR-ADM-23, 26 family part): spec 011.
- Payments, failed payments and refunds (FR-ADM-16): deferred in the SRS.
- Export and deletion of customer data and retention rules: the later privacy spec (listed in 003's and 004's follow-ups). Erase (AC-ADM-38) waits for it.
- The cook app itself (accept screen, jobs, visit log): spec 008. Here the admin side of accept and decline only.

## Needs from you
1. **Background check.** How it is done today (a vendor, the police verification letter, a phone check?). The system only records the result and who recorded it; it does not run checks.
2. **Time limits** for late, no show and complaint response (defaults below).
3. **Who the first super admin is** (an email, for 003's first invite) and which staff hold which role.
4. **Supabase Storage** for cook documents and photos, with a private bucket. I will write the access rules; you create the bucket. Part 2 only.
5. **Supabase keys** and the 003 settings, as in 003 and 004, before any part 2.

## Open questions (defaults used)
- **Permission matrix conflict.** 003's matrix lets only super admin, AI quality and dietitian read health data, but FR-ADM-15 and FR-ADM-24 say an admin reveals health details with a reason, and 004's AC-ONB-29 lets operations edit members. Default: operations may reveal and edit with a reason (added to the matrix as `reveal_health`, always audited); support never. This changes 003, so it is flagged here and needs your yes.
- **Late and no show:** late 15 minutes after the visit start, no show 60 minutes after. Complaint response: allergy and safety reports 1 hour, everything else 24 hours.
- **Distance:** left out until homes and cooks have locations (AC-ADM-09).
- **Permissions editable in the screen?** The SRS says "set role permissions". Default: the four roles and their permissions are fixed, so a mistake in a screen cannot open health data to the wrong people. A super admin can change who holds a role.
- **Override of a clash warning:** allowed for operations and super admin with a reason; never for an unapproved cook.
- **Reopening a rejected cook** needs a super admin, so a rejection is not quietly undone.
- **Complaint types** start as: allergy or safety, food quality, cook behaviour, late or missed visit, billing, other.

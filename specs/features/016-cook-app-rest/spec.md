# 016 Cook app: the rest
Status: Approved
Covers: FR-COOK-07, 10, 17, 18, 19 (P2), and the parts of spec 008 not yet built: applying (AC-COOK-05 to 07), dish suggestions and the
safety re-check (AC-COOK-26, 29), voice notes (AC-COOK-31), offline save (AC-COOK-34, 36) and photos (AC-COOK-39).

## What this delivers
Every cook screen in the design works on real data. Where something needs a service or a number we do not have yet, the screen says so
and invents nothing. Rules and database first, then screens, tests before code. Migrations start at 0040 (0039 is the admin session's).

## Parts, in build order
**A. Screens that only need our own database**
- AC-CKR-01 Schedule shows the cook's visits by week and month from their accepted and requested assignments, with leave days marked Off.
  A request not yet answered shows "Needs reply". No street address appears.
- AC-CKR-02 Availability saves morning (7 to 11), afternoon (11 to 4) and evening (4 to 8) for each weekday, and the most homes a day.
- AC-CKR-03 Request leave takes one or more future dates and a reason (Not well, Family, Travel, Other), shows how many visits are affected,
  and is listed as "Admin reviewing". A cook cannot approve their own leave. A date already requested is refused.
- AC-CKR-04 Ratings show the average stars, the count, the count for each star and the taste average, from customers' ratings of this cook.
  Recent reviews show the household number, stars and tags. The customer's free-text comment is not shown (it may mention health).
- AC-CKR-05 Help lets the cook report a household, pay, allergy or safety, or app problem. It joins the admin complaints queue, safety
  reports as high priority. "My reports" lists the cook's own reports and their status.
- AC-CKR-06 Profile shows the real rating and availability, with a link to each screen above.

**B. Money**
- AC-CKR-07 Earnings count served visits by day, week and month. Amounts appear only when an admin has set pay per visit; until then
  "to be set by the admin". Past visits keep the rate that applied on their date.
- AC-CKR-08 Payouts list payments an admin has recorded. The app moves no money and collects no bank account or UPI details.

**C. Working without a connection, and photos**
- AC-CKR-09 A log submitted offline is saved on the phone, shows "Saved on this phone", and uploads once when the connection returns
  (AC-COOK-34, 36). An upload that can never succeed is kept and marked "not sent".
- AC-CKR-10 The cook can add one photo to a finished visit, and upload documents from Profile. Files go to private storage that only that
  cook and admins can read.

**D. Dishes, voice and applying**
- AC-CKR-11 Up to three suggestions come from our verified recipes using the rule-based engine (no paid AI service). Every library dish,
  suggested or chosen, is checked on the server for each person before it is saved. A typed dish stays "not checked".
  A home that needs a dietitian (001 AC-GATE-02: a child, a condition, a listed medicine, pregnancy, breastfeeding) gets no suggestions, and no dish
  is cleared for it. An age that is not known counts as a child's.
- AC-CKR-12 "Tap and speak" opens the note box so the cook can use the phone keyboard's microphone. No audio is recorded or stored.
- AC-CKR-13 The application (about you, documents, availability) and its status screen work for someone signed in with a phone code. The
  person never gets the cook role from their own request (AC-COOK-06).

## Out of scope
Recipe-change re-accept (FR-COOK-09), the admin screens that approve leave, set pay and record payouts (admin app), bank payments,
a speech-to-text service and a paid AI service.

## Needs from you
1. **SMS provider**, so a new cook can get a sign-in code. Until then AC-CKR-13 is built but cannot be used.
2. **Pay per visit.** The amounts. Until then the screens say "to be set by the admin".
3. **Guides** (severe allergy, food handling). I will not write safety guidance myself; the two guides show as not added yet.
4. **Hindi and Marathi** text still needs a native speaker's check, as in 008.

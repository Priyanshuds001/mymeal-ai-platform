# 022 Export and delete: carry out what the customer asked for

Status: Approved 2026-12-22 with the default decisions. Built.
Builds on 013 part B (AC-ACC-27 to 30: the screens and requests), 016 (cook files), 020 and 021 (new personal data).

## The problem
A customer can ask for their data or for deletion. Both are recorded (`data_requests`), deletion also ends the subscription, and
then nothing happens. The screen says "Our team will follow up", but the team has no list and no tool.

## What this delivers
1. Staff see open requests.
2. An export the customer downloads in the app.
3. Deletion that erases what must go and keeps what must be kept, after the waiting period.

A home that has ever paid cannot simply be removed: payment and invoice records point at its subscription. So deletion erases
personal and health data and leaves an empty home record behind.

## Export
- AC-EXP-01 The owner gets one JSON file: home, members and their health and diet answers, consents, plans and meals, eating
  confirmations, ratings, their complaints, subscriptions, payments and invoices.
- AC-EXP-02 It holds nothing about another home, no staff notes, no AI or dietitian notes, and no cook's phone or documents.
- AC-EXP-03 It is built when the signed-in owner presses download, checked by the database, and is never stored or emailed.
- AC-EXP-04 Downloading closes the request and is logged.

## Delete
- AC-DEL-01 During the waiting period the owner can cancel, as today.
- AC-DEL-02 From the request on, no new plan is made and no upcoming meal is cooked, unless the period was already paid for.
- AC-DEL-03 After the waiting period these are erased: names, phone, email, address, health and diet answers, allergies, consents
  for AI, plans, meals, eating records, ratings, preferences, stock, grocery and WhatsApp messages, family links, photos.
- AC-DEL-04 Kept, with no name or health detail: payments, invoices, subscription dates, safety reports and the audit log.
- AC-DEL-05 The sign-in is removed. The same phone or email can later start a new, empty account.
- AC-DEL-06 A cook assigned to the home loses access to it at once and is told the visits have ended, not why.
- AC-DEL-07 Only a super admin carries out a due deletion, from the list, with a second confirmation. Nothing runs on a timer.
- AC-DEL-08 The erase is one transaction: all of it happens or none. It records who, when and what kinds, not the erased values.
- AC-DEL-09 A request that is not due, was cancelled or has an unpaid invoice is refused, and says why.

- Found while building: a cook's pay is worked out from served meals, so those cooking dates stay, with no dish, eaters or reasons.
- Records of health-data consent are kept (they hold no name), as proof that it was given.

## Screens (neither is in your design file)
- A **"Data requests"** card on the admin Customers page: home code, kind, date due, and "Delete now" for a due deletion.
- On **Privacy and data**, once an export is requested, the button becomes **"Download my data"**.

## Limits
- An erased home still shows in the admin Customers list, as "Erased".
- On a phone the export opens the share sheet with the text of the file; in a browser it downloads a file.
- Backups kept by the database provider age out on its own schedule; deletion there is not instant (AC-ACC-30).
- A file already downloaded is outside the app's control.
- No email or message is sent; there is no email sender yet.

## Decisions for you (defaults used unless you say otherwise)
1. **Waiting period:** 14 days (as now).
2. **Who deletes:** a super admin by hand (AC-DEL-07), not a timer. Someone must check the list.
3. **What is kept:** as in AC-DEL-04. How long payment records and safety reports must be kept is a legal question I cannot
   answer: please have it checked under Indian tax and data-protection law.
4. **Free text in kept records:** safety reports and complaints can contain names or health details typed by people. Default:
   erase the typed text of complaints, keep their type, date and outcome.

## Tests first
Database tests for every AC-EXP and AC-DEL item, run inside a rolled-back transaction on made-up homes only. No real account is
deleted while testing.

# 010 Subscriptions, trial and payments
Status: Approved (approved by the product owner on 22 Dec 2026, with every open question using the stated default; nothing is built from it yet). Built in the order: rules and database first, then the server routes, then the screens. The gateway adapter and live payments wait for the gateway test keys in "Needs from you".
Covers: FR-PAY-01, 02, 03, 07 (P1), NFR-09 (payment data stays with the gateway), the confirmation dialog for cancelling a subscription (SRS 11.1, P1), and the "charged or not" rules that spec 006 left here (paused days, skipped meals).
Builds on 002 (`subscriptions`, `payments`, `invoices`, row-level security), 003 (roles, audit), 006 (skip and pause), 007 (the admin sees status, does not change money) and 012 (native Customer app).
Not covered: refunds (FR-PAY-04), cook earnings and payouts (FR-PAY-05), configurable pricing by cook tier (FR-PAY-06). Those are P2.

## What this delivers
A customer starts a free trial, skips choosing a plan for now, or buys a daily, weekly or monthly plan and pays by UPI or card through a payment partner. They can see the plan, the next payment, the payment method and invoices, pause, change the plan, or cancel. **The platform never sees or stores card or UPI details** (NFR-09): it stores gateway references and the status the gateway reports. A cook is assigned either way (FR-PAY-07): the trial and skipping change billing, not service.

Money rules are code, not screens: what a payment is worth, when a subscription is active, and what a paused or skipped day costs are decided in tested TypeScript and in the database, and the phone only displays the result.

## Shape
- `lib/billing/` (pure TypeScript, no I/O, tested first):
  - `plans.ts`: the three billing kinds, price lookup, and the "total today" line. Prices come from a table, never from code or from the phone.
  - `lifecycle.ts`: subscription states (`pending_payment`, `active`, `paused`, `cancelled`, `expired`), the allowed moves, trial and renewal dates, and who may move them.
  - `credit.ts`: what a paused day or a skipped meal does to the next bill (the proration rules below).
  - `access.ts`: what a customer can do in each state (the access gate, AC-SUB-19).
  - `invoice.ts`: invoice numbers and the lines on an invoice.
  - `ports.ts`: `BillingPort` (create order, read payment) and a fake for tests. The real adapter talks to the gateway (default: Razorpay, which handles UPI and cards in India; Open questions).
- `db/migrations/NNNN_billing.sql` (next free number when built): `plan_prices` (kind, price in paise, active), `payment_events` (one row per gateway event id, for idempotency), billing settings (trial days, grace days), `subscriptions.paused_from` and `credit_days`, a partial unique index (one open subscription per household), and audited functions the server calls.
- Server routes (Next.js, like `/api/plan/generate`): create an order, a webhook the gateway calls, and a "refresh" the phone calls after paying. They use the phone's sign-in token and the server's gateway secret, which never reaches a phone.
- Screens (native Customer app, in the design's boards): Choose a plan, Subscription, and the cancel confirmation dialog.

## Acceptance criteria
### A. Choosing a plan (FR-PAY-01, FR-PAY-07)
- AC-SUB-01 **Choose your plan** shows the household's plan (name, meals a day, people), a Free trial option, Daily, Weekly and Monthly with prices read from `plan_prices`, Pay with UPI or Card, **Total today**, and a Skip. A kind with no active price is shown as "Not available yet" and cannot be chosen; the screen never shows a made-up price.
- AC-SUB-02 **Free trial** needs no payment. It creates an `active` subscription with `trial_ends_on` set from the billing setting (default 7 days; the SRS leaves it as [days]). During the trial everything works as on a paid plan.
- AC-SUB-03 A household can start **one** trial. A second attempt (after cancelling, or on another sign-in) is refused with a plain sentence and offers the paid plans.
- AC-SUB-04 **Skip** creates no subscription. The customer lands on Home, can choose a plan later from Profile, and a cook is assigned either way (FR-PAY-07). Skipping is never a dead end: Home and Profile show "Choose a plan" until one exists.
- AC-SUB-05 A household has at most one open subscription (`pending_payment`, `active` or `paused`). The database refuses a second one, so two quick taps or two phones cannot create two.
- AC-SUB-06 Before the trial ends, the customer is told (an in-app notice, 3 days and 1 day before) that a plan is needed. A trial that ends with no paid plan becomes `expired` (AC-SUB-19), also while it is paused, and the family is told. A job in the database does this every day at 9:00 in India; a missed day is made up the next day, and no reminder is repeated. While no plan has a price there is nothing to choose, so trials are neither ended nor announced as ending.

### B. Paying (FR-PAY-02, NFR-09)
- AC-SUB-07 The platform stores no card number, UPI id, CVV, bank account or token. The schema has no such columns and a test searches the migration and the code for them. The only payment-method detail kept is a **masked label** the gateway returns for display ("UPI ending ••9@upi", "Card ending 4242"), and it is never used to charge.
- AC-SUB-08 The server creates the gateway order. The **amount comes from `plan_prices` on the server**, never from the phone; the phone receives only the order id and public key. A request that names an amount is ignored.
- AC-SUB-09 A payment is **captured** only when the gateway's signed webhook says so. The signature is checked with the gateway secret before anything is read (constant-time compare); an unsigned or wrongly signed call changes nothing and is logged. The phone's own "payment successful" callback only asks the server to refresh and is never trusted.
- AC-SUB-10 Each gateway event id is processed once. Replaying a webhook (the gateway retries) creates one payment, one invoice and one state change (test: send the same event twice, count one).
- AC-SUB-11 A subscription becomes `active` only when its payment is `captured`. A failed or abandoned payment leaves it `pending_payment`, shows "Payment did not go through. You were not charged unless your bank says otherwise." and offers Try again. A pending subscription with no payment for 24 hours becomes `expired`.
- AC-SUB-12 Paying twice for the same open subscription is prevented by an idempotency key per order; if the gateway reports a duplicate capture, the second is marked for refund review (the refund itself is FR-PAY-04, P2) and the customer is not shown a second active period.
- AC-SUB-13 A captured payment issues an **invoice** with the next number in a gap-free `INV-nnnn` sequence, the household, the period, the amount, and the tax lines the business needs (Needs from you). The customer sees it under Invoices and can download it. An invoice is never edited; a correction is a new document.

### B2. Renewing a paid plan (approved by the product owner on 25 Dec 2026)
- AC-SUB-25 **Renew** shows on the Subscription screen from 3 days before the last paid day until the grace days run out, with the plan, the price and the new last paid day. Not on a trial, and a paused plan is resumed first. A plan whose last day to pay went by during a pause can be renewed on the day it resumes, and ends the next day if it is not.
- AC-SUB-26 The price and plan are the ones on record when the payment page opened, also if either changes before the family pays. Only one page is open per home (AC-SUB-12), and it closes before the plan can end. A failed try never shortens the grace days. A family that pauses with the page open and then pays keeps the days and stays paused.
- AC-SUB-27 The new days follow the last paid day, whether paid early or in the grace days. Only when they would all be over already (a late daily plan) do they start on the payment day. A plan change asked for earlier takes effect with this payment (AC-SUB-17).
- AC-SUB-28 The family is reminded in the app 3 days and 1 day before the last paid day, then every day of the grace days. A daily plan is reminded once a day. A missed day is made up and nothing is repeated. Nobody is asked to renew a plan that has no price.

### C. Managing the subscription (FR-PAY-03)
- AC-SUB-14 **Subscription** shows the plan, status (Active, On trial, Paused, Cancelled), the amount and billing kind, the next payment date, the payment method label, and Invoices (number, date, amount, Paid), as in the design. A household with no subscription sees "No plan yet" and Choose a plan.
- AC-SUB-15 **Proration rules** (defaults, Open questions): the unit is a calendar day of service.
  - A day the customer **pauses** (006 pause or a subscription pause) or **skips every meal of** is not charged. On a **daily** plan it is simply not billed. On a **weekly or monthly** plan it becomes a **credit day**: the paid period is extended by one day per credit day. It is never paid back as money (refunds are P2, by an admin).
  - A single skipped meal on a day with other meals still counts as a service day: there is no part-day credit.
  - A change after the cut-off (6 pm the day before, 006 AC-PLN-14) does not create a credit for that day.
- AC-SUB-16 **Pause service** here means a subscription pause for longer than the 30 days that 006 allows. It stops cooking and billing from the chosen day, tells the cook (007), and **Resume** restarts both from the next day. Credit days from a pause never exceed the days actually paused. If the cook left during the pause, the family can still resume: they are told, and the days from tomorrow that no other cook covers go to the homes that need a cook. A meal today that the pause came too late to stop is listed too, until its visit is over. A failed payment stops a pause only once the paid days are over.
- AC-SUB-17 **Change plan** (daily, weekly, monthly) takes effect at the **next billing date**, with no money moved today. The change is shown plainly before it is saved. The current period is honoured to its end. Choosing the current plan again takes a scheduled change back.
- AC-SUB-18 **Cancel subscription** opens a confirmation dialog that says what happens: service continues to the end of the paid period (a trial ends at once), the cook is told on the end date, and nothing is refunded by cancelling. A family that cancels while paused has no more visits, so the cook's hour is free at once, or after a meal that was already past its cut-off when they paused. A second step ("Cancel subscription") is required; closing the dialog changes nothing. The data is not deleted (that is 013, Privacy and data). An open payment page is closed before the plan is cancelled, by the family, by staff or by a request to delete the data. If it cannot be closed, nothing is cancelled and the person is asked to try again. If it was paid a moment ago, the family is asked to try again in a few minutes, and staff are warned first: they can still cancel, and then check that payment for a refund.

### D. What each state allows (the access gate)
- AC-SUB-19 `active` (paid or on trial) and `paused` (viewing only): full service. `pending_payment`: can view and pay; cannot confirm a new week. `expired` and `cancelled` after their end date: can view the plan history, profile, invoices and Choose a plan; **cannot confirm a new week or generate a plan**. A week already confirmed inside a paid period is still cooked. The check is in the database (the confirm function), not only on the phone. A trial is over when its end date has passed, even if nothing has marked it `expired` yet. In the grace days a new week can still be confirmed.
- AC-SUB-20 A renewal payment that fails starts a **grace period** (default 3 days). The customer is told each day; service continues during the grace period; after it the subscription becomes `expired` (AC-SUB-19). A failed try on a plan that is not due yet (more than 3 paid days left) starts nothing.

### E. Audit and staff view
- AC-SUB-21 Starting a trial, every payment event, a plan change, a pause, a resume and a cancel write an `audit_log` row (who, what, when, no card details). An admin (operations, support, super admin) can see a household's subscription status and invoices read-only in the customer profile (007 part B); no admin screen here moves money.
- AC-SUB-22 Another customer cannot read or write a household's subscription, payments or invoices (row-level security test repeated from 002 for the new tables).

### Screens and quality
- AC-SUB-23 Choose a plan, Subscription and the cancel dialog match the design file (screens 25 and 26) and work at 375 px wide with labels and large text. The "Pay with" buttons are real buttons with labels.
- AC-SUB-24 A slow or failed order, payment or refresh shows a plain message and changes nothing. A double tap makes one order. Closing the payment page and coming back shows the true state, fetched from the server.

## Out of scope (other specs)
- Refunds and partial refunds (FR-PAY-04), earnings and payouts (FR-PAY-05), pricing by meal count, people and cook tier (FR-PAY-06): P2. This spec has one price per kind.
- GST filing and accounting exports; this spec only issues invoices.
- Deleting an account and its data (013).
- Sending the payment notices by WhatsApp, SMS or push (012-D); this spec writes the in-app notices.

## Needs from you
1. **A payment gateway account** (default Razorpay) and its **test-mode** keys. Put the keys in the server's `.env.local` yourself; do not paste them into chat. The secret stays on the server only.
2. **Prices** for Daily, Weekly and Monthly (the design shows [price] placeholders) and the **trial length** (the SRS shows [days]).
3. **Business details for invoices:** legal name, address, GSTIN and the tax rate and service code the business uses. Without them invoices cannot be issued in a legally usable form.
4. **Cancellation and refund policy wording** (shown in the cancel dialog and in the terms).
5. A decision on **autopay** (below).

## Open questions (defaults used)
- **Gateway:** Razorpay is assumed because it supports UPI and cards in India with a hosted checkout. Another gateway changes only the adapter.
- **How the phone pays:** a **hosted checkout page** opened from the app, with a return link, so it also works in Expo Go and avoids a native payment SDK. A native SDK would need a development build (spec 012-D). To be confirmed.
- **Renewals:** the customer pays each period from a reminder and a pay link. Automatic debit (UPI autopay or card mandates) needs the gateway's recurring product and extra approvals, so it is a later change, not the default.
- **Proration:** the credit-day rules in AC-SUB-15 are a default, not from the SRS ("defined proration rules" is open). They need your sign-off.
- **Masked payment label:** the design shows a full UPI id ("asha@upi"). The default shows a masked label so the platform holds no payment identifier of its own.
- **Store rules:** meals cooked at home are a real-world service, so paying outside the app store's own billing is expected; confirm this against the Apple and Google policies before submitting to the stores (012-D).

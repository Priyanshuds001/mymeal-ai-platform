# 018 Admin: cook performance, analytics, settings and AI configuration

Status: Approved (2026-12-22), with the defaults under Open questions
Covers: FR-ADM-06, 08, 20, 21.
Builds on spec 007 (cooks, complaints, audit), 009 (ratings), 010 (prices, trial), 016 (cook app), 017 (admin screens).
017 left these four out. This spec adds them.

## What this delivers
The last four admin menu items. Every screen follows its board exactly. A figure, switch or button the system cannot back shows a dash
or "not available yet". Nothing is invented, and a saved setting that nothing reads is not offered as working.

## Part A: cook performance (board 67; build first)
- AC-ADX-01 A table of cooks for the last 30 days with on time, rating, requests declined, open issues and a flag, and the four totals
  above it. Operations and super admin only.
- AC-ADX-02 On time is the share of visits that started no later than the late limit after the visit time (spec 007's 15 minutes).
  Rating is the average of the stars families gave the cook, not the taste of the dish. A rating without cook stars is not counted. Declined is declined requests out of all requests. A figure with no data shows a dash.
- AC-ADX-03 The flag, first match wins: **Act now** an open safety complaint, on time under 80% or 4 or more issues; **Review** 2 or
  more issues or on time under 90%; **Watch** 1 issue or declined over 10%; **Top** rating 4.8 or more, on time 98% or more and no
  issues; otherwise **Good**. A cook with fewer than 5 visits has no flag unless there is a safety complaint.
- AC-ADX-04 "Needs attention" lists the Act now and Review cooks with the reasons in words. "Send warning" and "Send tips" put a message
  in that cook's app notifications, and the send is audit-logged. No customer name or health detail is in the message.
- AC-ADX-05 Hygiene checks show a dash: the cook app does not send its checklist yet. Building that is a change to the cook app, not
  part of this spec.

## Part B: analytics (board 87)
- AC-ADX-06 For the last 30 days, quarter or year: active households, cooks active, meals served, retention after 3 months, average
  rating, meals served per week, active households per month, and a table by area (households, cooks, late visits, rating).
- AC-ADX-07 Super admin and operations only. Only totals are shown: no names, no health data, no export.
- AC-ADX-08 Retention shows a dash until some homes are at least 3 months old. "Why customers leave" shows "not collected yet": no
  cancel reason is asked of customers today. Revenue (FR-ADM-06) is not on the board and waits for payments.

## Part C: settings (boards 88 to 91). Super admin only; every change audit-logged
- AC-ADX-09 Service areas: add and edit an area with its pin codes, cook capacity and status (open, waitlist, not launched). "Cooks" is
  counted from cooks who list the area.
- AC-ADX-10 Plans and pricing: edit the price and on/off of each plan the system has (daily, weekly, monthly) and the trial days. A
  change never alters an invoice already made. No money moves.
- AC-ADX-11 Visit rules: the late and no-show limits, used by Operations today and by AC-ADX-02.
- AC-ADX-12 Notifications (89): shows what is really sent today, on which channel. WhatsApp, SMS and email are marked "not connected".
  Message templates and quiet hours are not available until a provider is connected.
- AC-ADX-13 Languages (90): shows what people can use today. Adding a language, translation percentages and export are not available:
  there is no translation system yet.
- AC-ADX-14 Terms and privacy (91): the consent version in use, the share of people who accepted it, and open data requests with who
  asked and when. Publishing a new version, sending an export file and erasing are not available until the texts and policy are given.

## Part D: AI configuration (board 86; build last). Super admin only; every change audit-logged
- AC-ADX-15 Hard safety rules are listed and have no switch. The database refuses any attempt to turn one off.
- AC-ADX-16 Limits (lowest daily calories, weight-change pace, pace that needs review, repeats in a week, trial days) are saved and
  read by the planner. A limit can only be made **stricter** than the built-in value (1200 kcal female, 1500 male, 0.5 kg a week),
  never looser. If the saved value cannot be read, the built-in value applies.
- AC-ADX-17 "Weekly meal plan generation" can be switched off; the server then refuses to generate and says why. Switches for the chat
  assistant, photo questions and cook suggestions show "not built yet".
- AC-ADX-18 Model and prompts shows the engine and rule version that made recent plans. Sandbox, publish and roll back are not available
  until a model is connected.
- AC-ADX-19 A home's area is read from its address when that names an area we serve or a cook works in. An area staff typed stays.

## Rules for every screen
017's AC-ADS-10, 11 and 12 apply: access is checked in the database, a refused save says why and changes nothing, and no health detail
is in a URL, list, log line or export.

## Out of scope
Payments, refunds and revenue reports; report downloads; connecting WhatsApp, SMS, email or a language model; sending the hygiene
checklist from the cook app; enforcing a waitlist at sign-up.

## Needs from you
1. Plan prices, when you want them real.
2. Service areas with pin codes and cook capacity.
3. A dietitian's confirmation of the safety limits before real customers.
4. Legal texts, and how long data is kept.

## Open questions (default used if you just approve)
1. Should safety limits ever be loosened from this screen? Default: no, stricter only.
2. Should a full area put new sign-ups on a waitlist? Default: record it only; sign-up is unchanged.
3. Are the flag thresholds in AC-ADX-03 right? Default: as written.
4. Should Operations edit settings? Default: super admin only.

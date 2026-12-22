# 017 Admin web screens, remaining

Status: Approved (2026-12-22), with the three default answers under Open questions
Covers: FR-ADM-04, 06 (day view only), 09, 12, 13, 14, 15, 17, 19, 22, 23, 24 to 28; FR-AI-05 / FR-ADM-18 (review of flagged plans).
Builds on spec 007 (A screens built; B and C have rules and database only), 006 (plan review), 011 (unavailable items, family link),
016 (cook leave, reports, pay, applications).

## What this delivers
The screens staff still need to run the service. Every screen follows its board in the design file exactly. A number or button the
system cannot back is shown as "not available yet", never invented.

Where spec 007 already has a criterion, this spec only asks for its screen and keeps the 007 ID. New behaviour has an `AC-ADS` ID.

## Part A: running the day (build first)
| Screen | Board | Criteria |
|---|---|---|
| Operations today | 80 | AC-ADM-22 to 24 |
| Overview | 60 | AC-ADS-01 |
| Complaints | 83 | AC-ADM-28 to 30, AC-ADS-02 |
| Safety log and health-data views | 84 | AC-ADM-31 to 33 |
| Flagged plans waiting for review | 85 | AC-ADS-03 |

- AC-ADS-01 Overview shows only figures worked out from stored data: active homes, cooks on shift, meals served today, average cook
  rating, and links to what needs action. A figure with no data shows a dash.
- AC-ADS-02 Reports raised by cooks (016) appear beside customer complaints, can be opened and closed with a note, and the cook sees
  that it is closed.
- AC-ADS-03 A super admin, AI quality or dietitian sees plans waiting for review, opens one, and approves or rejects it with a note,
  using 006's rules. Without this a flagged plan cannot reach the customer. Other roles cannot open it.

## Part B: cooks
| Screen | Board | Criteria |
|---|---|---|
| Leave and replacement | 65 | AC-ADS-04, 05 |
| Cook payouts | 66 | AC-ADS-06, 07 |
| Cook page: documents | 62, 64 | AC-ADM-05, 06, AC-ADS-08 |
| Change requests | 80 queue | AC-ADM-17 |
| New cook from an application | 62 | AC-ADS-09 |

- AC-ADS-04 A leave request shows the days, reason and the visits affected. Operations approves or declines; the cook sees the result.
- AC-ADS-05 An approved leave day lists each visit left without a cook, and a replacement is picked for that day (AC-ADM-16). The
  request becomes "replacement found" only when every visit has one.
- AC-ADS-06 A super admin sets the pay per visit from a date. A rate never changes money already recorded.
- AC-ADS-07 The week's payouts show each cook's visits and amount. A super admin records a payout and marks it paid. No money moves
  through this system; it records what was paid outside it.
- AC-ADS-08 Documents open through a link that expires in minutes, for operations and super admin only. Each opening is audit-logged.
- AC-ADS-09 For an approved applicant, a super admin creates the cook account: name and PIN (AC-ADM-19). An applicant account that
  also has a home is refused with a message, because one account cannot be both (open question 1).

## Part C: customers, homes and team
| Screen | Board | Criteria |
|---|---|---|
| Customers | 81 | AC-ADM-25 |
| Home | 82 | AC-ADM-26, 27, 36 |
| Add home, edit home, edit member | 94 to 96 | AC-ADM-37 |
| Family link | 97 | 011's family link rules |
| Delete home | 98 | AC-ADM-38 (erase stays "not available yet") |
| Unavailable items | 93 | 011's rules; sending on WhatsApp stays "not available yet" |
| Team and roles | 92 | AC-ADM-34, 35 |

## Rules for every screen
- AC-ADS-10 Access is checked in the database, not only by hiding menu items. A role sees only the menu entries it can open.
- AC-ADS-11 A refused or failed save says why in plain words and changes nothing. A save refreshes every admin page already loaded.
- AC-ADS-12 No health detail appears in a URL, a list, a log line or an export.

## Out of scope
Analytics (87), Cook performance (67), AI configuration (86), Settings (88 to 91), refunds and failed payments, bank transfers,
exports and report downloads, the AI charts on board 85, cook photos.

## Needs from you
1. Time limits for late, no show and complaint response (defaults: 15 min, 60 min; 1 hour for allergy, 24 hours otherwise).
2. The pay per visit amount, when you want real payouts.
3. Who holds each staff role. Test cooks, homes and reports used to try saves will be clearly labelled and removed.

## Open questions (defaults used)
1. Applicant who is also a customer: default is to refuse and ask them to apply with another number. The alternative, one account with
   two roles, changes spec 003.
2. Operations may reveal health details with a reason (spec 007's default). It widens who sees health data, so it needs your yes.
3. Recording payouts and setting pay: super admin only.

# P1 roadmap (build order)
Each item is a feature spec under `specs/features/`. Status is in `TRACE.md`. Screens are in `specs/reference/design-screens.md`.

1. 001 Safety core: targets, nutrition, rule engine, dietitian gate. **Built.**
2. 002 Database: schema and row-level security for the SRS section 8 entities, seed of verified ingredients. **Built.** Runs in schema `mymeal` of the Supabase project mymeal-ai-platform (eu-west-1).
3. 003 Auth and roles: mobile code and Google for customers (FR-CUS-01), name + 4-digit PIN for cooks (FR-COOK-29), admin roles (FR-ADM-22). **Built** (rules, database, server logic; the Supabase adapters and route guards come with 004).
4. 004 Onboarding and household: four steps, members, fasting days, consent (FR-CUS-02/03/14..19, FR-ADM-24/25). **Built (part 1: rules and database; screens in part 2).**
5. 005 AI engine interface and plan generation with validate-and-regenerate loop (FR-AI-02/03/10/13/14/15, SAF 6.1). **Built.**
6. 006 Plan review: calendar, swaps, skip and pause, confirm, dietitian gate (FR-CUS-04/05/10/19, FR-AI-05, FR-ADM-18). **Built (part 1); screens and adapter in part 2.**
7. 007 Admin: cook verification, assign a cook, today board, customers, complaints queue, safety and audit logs, team and roles,
   schedule, home and cook management (FR-ADM-01/02/04/09/10/11/14/15/17/18/19/22/24..28, FR-COOK-02/03). **Approved** (three parts: A cooks and
   assignments, B oversight, C team and homes).
8. 008 Cook app: apply and status, jobs, today, visit, four-step meal log with offline save, finish visit (FR-COOK-01/04..06/11..14/16/20..29).
9. 009 Consumption confirmation, ratings and nutrition totals (FR-NUT-01/02/05, FR-CUS-06, SAF-08/09; part C P2: nutrition views, score, history). **Approved.**
10. 010 Subscriptions, trial and payments (FR-PAY-01/02/03/07). **Approved.**
11. 011 Unavailable items and family page: safe swap, WhatsApp YES/NO, no-sign-in family link (FR-ADM-23/26, FR-COOK-27 pantry), with the grocery list and Pantry (FR-GRO-01..04). **Approved.**
12. 012 Native apps: Customer and Cook as Expo apps (iOS and Android) over the same backend; Admin stays web. **Approved** (parts A foundation and sign-in, B customer screens, C cook app, D notifications and store builds).
13. 013 Customer account: Profile, My plan and cook change request, Notifications, Fasting day (P1); Help, complaints, Privacy, export and delete (P2) (FR-CUS-08/09/11/12/13/16). **Approved.**

## Notes from the SRS review
- FR-COOK-22..26 are tagged **P0** in the SRS (the cook's Today screen and four-step log). They are the first things in 008.
- The SRS has no separate dietitian screen: the AI quality admin reviews flagged plans in AI monitoring (FR-ADM-18). Spec 006 follows that.
- P2 and P3 items (grocery, hygiene, leave, payouts, analytics, chat, photo) are not in this list. The design shows their screens; they are built after P1.

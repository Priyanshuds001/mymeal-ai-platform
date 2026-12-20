# P1 roadmap (build order)
1. 001 Safety core (this commit): targets, nutrition, rule engine, dietitian gate.
2. 002 Database: schema and row-level security for the SRS section 8 entities, seed of verified ingredients.
3. 003 Auth and roles: mobile code and Google for customers, name + PIN for cooks, admin roles.
4. 004 Onboarding and household: four steps, members, fasting days, consent (FR-CUS-14..18).
5. 005 AI engine interface and plan generation with validate-and-regenerate loop (FR-AI-02/03/10/13).
6. 006 Plan review: calendar, swaps, confirm, dietitian gate in admin (FR-CUS-04/10/19, FR-ADM-18).
7. 007 Admin: cook verification, assignment, today board, audit and safety logs (FR-ADM-*).
8. 008 Cook app: jobs, visit, four-step log, offline (FR-COOK-*).
9. 009 Consumption confirmation and nutrition totals (FR-NUT-01/02, SAF-08/09).
10. 010 Subscriptions and payments (FR-PAY-01/02/03/07).

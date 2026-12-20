# Product: MyMeal AI

AI plans safe, personalised meals for each customer. An admin sends a home cook to prepare them in the customer's home.
Three apps (Customer, Cook, Admin) share one backend, one database and one replaceable AI engine.

## Roles
Customer, Cook, Dietitian (restricted admin), Admin (Super admin, Operations, Support, AI quality).

## Decisions (SRS 2.2)
- Admin assigns cooks. Customers cannot browse or book cooks, only request a change. No AI cook matching.
- AI proposes, people approve. The customer confirms every plan. Medical plans also need a dietitian.
- Safety is code, not model output. Allergen checks and nutrition totals are deterministic.
- One backend, role-based access, row-level security for health data.
- The AI engine sits behind a versioned, schema-validated interface.

## Release phases
P1 MVP (this build): auth and roles, health and family profiles, targets, weekly plan with recipes, rule engine,
dietitian gate, calendar and swaps, admin cook assignment, customer Home / My plan / Profile, cook schedule and status,
subscriptions and payments, consumption confirmation, minimal admin, audit log.
P2: monthly plans, adaptation, grocery, hygiene, leave, reports, complaints, refunds, payouts, analytics.
P3: chat assistant, photo estimates, gap detection, AI monitoring, stock.

## Non-goals
AI cook matching, cooks browsing households, medical diagnosis, prescribing diets without dietitian approval.

## Open questions that affect the build (defaults used until answered)
- Nutrition reference DB: IFCT assumed; seed data is a small verified sample, not a licensed dataset.
- Which conditions need a dietitian: any declared or typed condition, pregnancy, breastfeeding, age under 18.
- Fastest allowed pace without a dietitian: 0.5 kg/week (configurable).
- Lowest calories: 1200 (female) / 1500 (male) (configurable).

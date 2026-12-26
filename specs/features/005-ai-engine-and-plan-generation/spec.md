# 005 AI engine interface and plan generation
Status: Built (105 tests pass across the repo; see specs/TRACE.md). Amended: AC-AI-09, 25, 28 at build start; decisions below.
Covers: FR-AI-02, FR-AI-03, FR-AI-04, FR-AI-10, FR-AI-13, FR-AI-14, FR-AI-15, FR-ADM-03, FR-ADM-04, SAF-01, 04, 05, 07, 12, 13, 14,
SAF section 6.1 (rule engine behaviour), NFR-04, NFR-05. Builds on 001 (rule engine) and 002 (tables).

## What this delivers
A versioned AI engine interface, a plan generator that treats every engine output as untrusted, and a deterministic engine that
works with no model at all. The plan generator asks the engine for meals, checks every meal with the 001 rule engine, recomputes
nutrition from ingredients, regenerates on failure, and decides whether the plan needs a dietitian. No screens.

## Shape (all in `lib/ai/`, pure TypeScript, no I/O in the core)
- `engine.ts` the `AiEngine` interface and its schemas: `generatePlan`, `generateRecipe`, `suggestSubstitution`.
  Every result carries `engineVersion` and `promptVersion`. (`calculate_targets` stays in `lib/domain/targets.ts`: targets are formulas, not model output.)
- `schemas.ts` runtime validation of engine output. Output that does not match is rejected, never repaired.
- `inputs.ts` the required-input gate and defaults (section 3.3 of the SRS).
- `generate-plan.ts` the orchestrator: ask, validate, regenerate, decide status.
- `rule-based/` the deterministic engine and a small recipe library built from the seed ingredients. It is the test double, the
  offline fallback, and the first real engine.
- `ports.ts` the storage and logging ports the orchestrator calls (plan store, validation log, review queue). An in-memory
  implementation is used in tests; the Supabase implementation comes with spec 006.

## Acceptance criteria
### Inputs (FR-AI-13)
- AC-AI-01 Given a household missing any required input (sex, age, height, weight, goal and pace, activity, meals wanted, diet, allergies declared (may be none), conditions declared (may be none), at least one cuisine), when a plan is requested, then no engine call is made and the result lists exactly the missing inputs.
- AC-AI-02 Given optional inputs are absent, then the stated defaults are used: medium spice, low oil, no budget limit, gas stove and pressure cooker.
- AC-AI-03 Given a household member other than the account holder is missing required details, then that member's meals are not planned and the result says who and what is missing; planned members are unaffected (FR-CUS-18).
- AC-AI-30 A child under 2 is never planned automatically, whatever details are given: the result lists them as left out (`under2`), the Household screen says "Ask your dietitian", and the rest of the family is planned as usual. Weeks made before this rule keep the meals they have.

### Engine interface (FR-AI-10, NFR-04)
- AC-AI-04 Every engine result is parsed by its schema; a result with an unknown field type, a missing field or a negative quantity is rejected and counts as a failed attempt.
- AC-AI-05 Every stored plan, meal and recipe records the `engineVersion` and `promptVersion` that produced it.
- AC-AI-06 Nutrition figures stated by an engine are discarded; displayed totals come from `computeNutrition` over the recipe lines and are labelled `verified` (SAF-04, FR-AI-04).
- AC-AI-07 Swapping the engine implementation requires no change to `generate-plan.ts` (tested by running the same cases against two engines).
- AC-AI-08 Text from an engine that names a diagnosis or a treatment (a denylist of terms such as "diagnose", "cure", "prescribe", "treatment for") is rejected (SAF-07). The check is a heuristic and is listed as a known limit.

### Generation and validation (FR-AI-02, FR-AI-03, SAF 6.1)
- AC-AI-09 A 7-day plan has breakfast, lunch, dinner and snack for every planned person and day, and no dish repeats for the same person within the week (FR-AI-02). On a fasting day a repeat is allowed only when every unused fasting-allowed dish for that slot is already used.
- AC-AI-10 Every meal is checked with `validateMeal` against every person who eats it. A meal with any violation is never stored as part of a valid plan (SAF-01, 02, 12, 14).
- AC-AI-11 When a meal fails, the orchestrator asks the engine again, passing the violations as constraints, up to `maxAttempts` (default 3, configurable). The first valid result is used.
- AC-AI-12 When all attempts fail, the plan is marked `rejected`, placed on the admin review queue, and the customer is told it is being prepared. No partial plan reaches the customer or a cook.
- AC-AI-13 Every block is written to the validation log with rule id, plan id, ingredient and outcome (FR-ADM-04).
- AC-AI-14 Recipe quantities scale to the household's servings, each person's portion follows their own calorie target, and each recipe carries method, oil level, spice level and preparation time (FR-AI-03).
- AC-AI-15 A day's verified calories are within 15% of the person's target; a day outside that is regenerated, and if it cannot be met the plan says which day and why (it is not hidden).

### Shared meals and fasting (FR-AI-14, FR-AI-15, SAF-13, SAF-14)
- AC-AI-16 Each person is planned against their own targets and constraints first; meals eaten together are merged only when the shared dish passes for every eater.
- AC-AI-29 The rule-based engine prefers dishes rich in protein, so that a day approaches the protein target. A person with a condition or a medicine keeps the plain rotation (a dietitian decides).
- AC-AI-17 Where a shared dish fails for one eater, a separate dish is planned for that person and the others keep the shared dish.
- AC-AI-18 A packed lunch is planned for anyone whose lunch is eaten away from home (`member_meals.packed_lunch`).
- AC-AI-19 On a fasting day that person's meals use only fasting-allowed ingredients (upvas food or fruits and milk), allergens and medical rules still apply, and water-only fasts are never planned (FR-AI-14, SAF-13).
- AC-AI-20 If fasting dishes cannot reach the protein target, the plan carries a note saying so and nearby days are adjusted (FR-AI-14).

### Dietitian gate (SAF-05, FR-ADM-03)
- AC-AI-21 After validation the plan's status is `validated` for a healthy adult household and `pending_dietitian_review` when `requiresDietitianReview` is true; the reasons are stored. It never goes straight to `confirmed`.
- AC-AI-22 A plan that touches a person under 18, pregnancy, a condition, or a fasting plan for a person with a condition or a child is flagged for the AI monitoring list with the reason (FR-ADM-18).

### Resilience (NFR-05)
- AC-AI-23 When the engine throws, times out or is unavailable, `generatePlan` returns an `engine_unavailable` result; existing confirmed plans, assignments and schedules are not read or modified.
- AC-AI-24 A request that is already in flight for the same household and dates is not started twice.

## The deterministic engine (`rule-based/`)
- AC-AI-25 It plans from a library of at least 9 dishes for each of breakfast, lunch, dinner and snack (at least 36), built only from ingredients in the 002 seed, with vegetarian and non-vegetarian dishes and at least 3 fasting-allowed (upvas or fruit and milk) dishes per slot.
- AC-AI-26 Given the same input it returns the same plan (no randomness without a seed).
- AC-AI-27 It never uses an ingredient with no allergen declaration for a household that declares any allergy (SAF-02).

- AC-AI-28 `lib/domain/sample-ingredients.ts` (the TypeScript copy used by the engine and tests) has exactly the ingredient ids of `db/migrations/0003_seed_ingredients.sql`.

- AC-AI-29 A milk or fruit plate is a lunch or dinner only when someone eating it is fasting. It is never planned, offered as a swap or suggested to a cook otherwise.
- AC-AI-30 The library has at least seven breakfasts of 320 kcal or more that are vegan, Jain and free of milk, gluten, nuts, soya, sesame and mustard, so a family that eats together still has other breakfasts to choose from. A tall, active adult of any diet who avoids milk, gluten, peanut, soya and tree nuts has at least two other dishes for every meal of the week. A dietitian reviews them before launch.
- AC-AI-31 The rule-based engine serves soya (chunks or tofu), paneer, egg and meat or fish at one meal a day each when another dish is possible, and one serving holds at most 70 g of dry soya chunks. Every other day's snack has fruit when a suitable one is left.
- AC-AI-32 Among safe dishes it prefers those that suit each eater: no jaggery, sugar, sabudana, banana or potato for diabetes or PCOS; no ghee, coconut, mutton or paneer for cholesterol or heart; protein at most 15% of the energy for a kidney condition; no papaya in pregnancy; no nuts under the age of 5. It is a preference: it never leaves a meal without a dish, never replaces a safety rule, and the dietitian still reviews the plan. PROVISIONAL until a dietitian confirms the list.
- AC-AI-33 Sprouts are cooked before they are served.
- AC-AI-34 The same rules hold for the AI model's dishes. One that suits someone badly, or repeats soya, paneer, egg or meat that day, is replaced by the rule-based engine's dish; it is used only when there is no other. Salt is cut to 1 g a serving.
- AC-AI-35 When the AI model answers in words instead of sending a plan, it is reminded once. After that the rule-based engine plans.

## Amendments (made at build start, with the reason)
- AC-AI-09 and AC-AI-25: the first draft asked for 20 dishes and no repeats in a week. Four meals a day for seven days is 28 slots per person,
  so 20 dishes could never satisfy it. The repeat rule is now per person, and the library needs 9 or more dishes per slot.
- AC-AI-28 is new: the engine needs the ingredient data in TypeScript, and the SQL seed is the source of truth, so a test guards against drift.
- Known limit: vegan and Jain households and households allergic to milk will often have too few safe dishes in this small library. They are
  rejected and escalated to an admin (AC-AI-12), never given an unsafe plan. A larger library is a later task.

### Decisions made while building
- AC-AI-09: "every slot" means every slot the customer wants (`mealsWanted`). The daily calorie target in AC-AI-15 is the person's target times the share of those slots (breakfast 25%, lunch 30%, dinner 30%, snack 15%).
- AC-AI-14: a portion is the person's slot target divided by the dish's calories, held between 0.5 and 2 times. A portion at either limit is "clamped". A day that misses by more than 15% is regenerated only for its clamped meals; if it still cannot be met, the plan says so (AC-AI-15).
- AC-AI-11: after a failed shared dish, the people it passed for keep it, and each person it failed for is asked again on their own. Dishes already used by those people are passed to the engine to avoid.
- AC-AI-20: "nearby days are adjusted" means one extra engine call for the day before and after, asking for higher-protein dishes. A replacement is kept only if it is safe, not a repeat, and no worse on portion limits. This call is best effort and does not count against `maxAttempts`.
- AC-AI-24: the lock is held by the caller-supplied `RequestLock` port. The in-memory one only covers one process; spec 006 supplies a database-backed lock.
- AC-AI-08 is a word list (cure, diagnose, prescribe, "treatment for", and a few more). It is a known limit, not a guarantee.
- Not built here, as planned: a language-model adapter (005b), calendar swaps (006), and the Supabase implementations of the ports (006).

## Out of scope here
- A language-model adapter (Claude or another). It is a later step behind the same interface; see the open questions.
- Substitutions and swaps in the customer calendar (006, FR-AI-05); only the engine method is defined here.
- 28-day plans, adaptation, chat and photo (P2/P3).
- Screens, auth, payments, notifications.

## Open questions (defaults used)
- Language model: default is to ship the rule-based engine first and add a model adapter as 005b once you confirm the provider, a
  budget and an API key (the key would be held server-side only, never in the app). Which provider do you want, if any?
- Schema validation: default is the `zod` package (one new dependency).
- `maxAttempts` default 3; engine timeout default 60 seconds (NFR-06).
- Recipe library: the 20 dishes are a development sample written by me and need review by a dietitian or chef before launch.
- Nutrition source: still the 002 sample dataset, not licensed IFCT (open question in `00-product.md`).

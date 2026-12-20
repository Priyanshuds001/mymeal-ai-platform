# 005 AI engine interface and plan generation
Status: Draft (needs your review before tests and code)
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

### Engine interface (FR-AI-10, NFR-04)
- AC-AI-04 Every engine result is parsed by its schema; a result with an unknown field type, a missing field or a negative quantity is rejected and counts as a failed attempt.
- AC-AI-05 Every stored plan, meal and recipe records the `engineVersion` and `promptVersion` that produced it.
- AC-AI-06 Nutrition figures stated by an engine are discarded; displayed totals come from `computeNutrition` over the recipe lines and are labelled `verified` (SAF-04, FR-AI-04).
- AC-AI-07 Swapping the engine implementation requires no change to `generate-plan.ts` (tested by running the same cases against two engines).
- AC-AI-08 Text from an engine that names a diagnosis or a treatment (a denylist of terms such as "diagnose", "cure", "prescribe", "treatment for") is rejected (SAF-07). The check is a heuristic and is listed as a known limit.

### Generation and validation (FR-AI-02, FR-AI-03, SAF 6.1)
- AC-AI-09 A 7-day plan has breakfast, lunch, dinner and snack for every planned person and day, and no dish repeats within the week (FR-AI-02).
- AC-AI-10 Every meal is checked with `validateMeal` against every person who eats it. A meal with any violation is never stored as part of a valid plan (SAF-01, 02, 12, 14).
- AC-AI-11 When a meal fails, the orchestrator asks the engine again, passing the violations as constraints, up to `maxAttempts` (default 3, configurable). The first valid result is used.
- AC-AI-12 When all attempts fail, the plan is marked `rejected`, placed on the admin review queue, and the customer is told it is being prepared. No partial plan reaches the customer or a cook.
- AC-AI-13 Every block is written to the validation log with rule id, plan id, ingredient and outcome (FR-ADM-04).
- AC-AI-14 Recipe quantities scale to the household's servings, each person's portion follows their own calorie target, and each recipe carries method, oil level, spice level and preparation time (FR-AI-03).
- AC-AI-15 A day's verified calories are within 15% of the person's target; a day outside that is regenerated, and if it cannot be met the plan says which day and why (it is not hidden).

### Shared meals and fasting (FR-AI-14, FR-AI-15, SAF-13, SAF-14)
- AC-AI-16 Each person is planned against their own targets and constraints first; meals eaten together are merged only when the shared dish passes for every eater.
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
- AC-AI-25 It plans from a library of at least 20 dishes built only from ingredients in the 002 seed, covering breakfast, lunch, dinner and snack, vegetarian and non-vegetarian, and at least 4 upvas dishes.
- AC-AI-26 Given the same input it returns the same plan (no randomness without a seed).
- AC-AI-27 It never uses an ingredient with no allergen declaration for a household that declares any allergy (SAF-02).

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

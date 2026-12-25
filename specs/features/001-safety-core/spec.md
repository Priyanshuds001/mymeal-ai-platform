# 001 Safety core
Status: Approved (build it)
Covers: FR-AI-01, FR-AI-04, FR-AI-14, FR-AI-15, FR-NUT-05, FR-ADM-03, SAF-01, 02, 04, 05, 06, 12, 13, 14.

## Targets (`lib/domain/targets.ts`)
- AC-TGT-01 Given a person, when targets are calculated, then BMR uses Mifflin-St Jeor and is scaled by an activity factor
  (1.2, 1.375, 1.55, 1.725, 1.9).
- AC-TGT-02 Given goal lose, then daily calories fall by pace x 7700 / 7.
- AC-TGT-03 Given the result is under the floor (1200 F / 1500 M), then calories are raised to the floor and `flooredAtMinimum` is true.
- AC-TGT-04 Macros: protein 1.6 g/kg (1.2 for sedentary), fat 25% of calories, carbs the remainder; they sum to the calorie target.
- AC-TGT-05 `medicalFlag` is true for any condition, typed condition, listed medicine or supplement (019), pregnancy, breastfeeding, age under 18, or loss pace above 0.5 kg/week.
- AC-TGT-06 For a person under 18 the floor is not the adult one: it is the "sedentary" figure for their age and sex in Dietary Guidelines for Americans 2010, Appendix 6 (1000 kcal at age 2 to 2400 for a boy of 17; under 2 uses the figure for 2; sex not known uses the higher). The admin's limits (018) are for adults and do not change it. A dietitian still checks every child's plan, and should confirm these figures for Indian children.

## Nutrition (`lib/domain/nutrition.ts`)
- AC-NUT-01 Totals equal the sum of ingredient quantity x per-100 g values (SAF-04).
- AC-NUT-02 The result is labelled `verified`.
- AC-NUT-03 An ingredient missing from the verified database, or a quantity <= 0, is rejected.
- AC-NUT-04 Totals scale with servings.

## Rule engine (`lib/domain/safety.ts`)
- AC-SAF-01 A declared allergen in any line blocks the meal for that person (SAF-01).
- AC-SAF-02 An undeclared or unknown ingredient blocks the meal for anyone with an allergy, and is fine for others (SAF-02).
- AC-SAF-12 A typed allergy that could not be mapped blocks until an admin confirms it (SAF-12).
- AC-SAF-14 A shared meal is checked against every eater; each violation names the person (SAF-14).
- AC-DIET-01 Diet rules: vegetarian blocks meat and egg; eggetarian allows egg; vegan also blocks milk and egg; jain also blocks
  root vegetables and onion/garlic.
- AC-FAST-01 Upvas fasting allows only upvas-allowed ingredients (no grains, onion or garlic).
- AC-FAST-02 Fruits-and-milk fasting allows only fruit and milk.
- AC-FAST-03 Fasting never relaxes allergens (SAF-13).

## Dietitian gate
- AC-GATE-01 A healthy adult household needs no review.
- AC-GATE-02 Review is required for a condition, typed condition, listed medicine or supplement (019), pregnancy, breastfeeding, or any member under 18 (SAF-05, SAF-14).
- AC-GATE-03 Review is required for a fasting plan of a person with a condition or a child (SAF-13).
- AC-GATE-04 The result lists the reasons.

## Out of scope here
Plan generation by AI, persistence, screens. See `roadmap.md`.

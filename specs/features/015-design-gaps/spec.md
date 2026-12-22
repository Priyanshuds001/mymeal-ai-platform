# 015 Customer design gaps that need new stored data

Status: Approved (22 Dec 2026, by the product owner, with the averaged formula in AC-GAP-03).
Covers: the places where the Customer app still differs from the design boards because nothing stores the answer. Builds on 004, 006, 009, 012 and 013.

## What this delivers

| # | Board | Gap | Proposed storage |
|---|---|---|---|
| 1 | 22 Your day | "Your work" (Desk job, On my feet, Shift work, Work from home, Not working) and "When do you exercise" (I do not, Morning, Afternoon, Evening) | `health_profiles.work_type`, `health_profiles.exercise_time` |
| 2 | 35 Add a person | Cuisines they like, foods they dislike, spice, meals eaten at home, per person | `health_profiles.cuisines`, `dislikes`, `spice`, `meals_at_home` |
| 3 | 21 About you | Sex also offers "Other" and "Prefer not to say" | widen the `sex` check |
| 4 | 15 Rate | A star rating for the cook | `meal_ratings.cook_stars` |
| 5 | 14 Upvas day | "Remove fasting day" changes the plan already shown | a database function that removes the rule and that week's entry in `meal_plans.fasting` |
| 6 | 17 Profile | Address row, with a screen to edit it | existing `household_addresses`; no board for the edit screen |

## Acceptance criteria

- AC-GAP-01 Work and exercise time are optional, saved per person, and read back on the next visit. The planner does not use them until a later spec says how; the screen does not claim that it does (the board's line "We plan lighter or higher-protein meals around it" is left out).
- AC-GAP-02 A person's tastes and meals at home are optional. When empty, the household's answers apply. A dish is never suggested that breaks any eater's allergy or diet, whatever the tastes say.
- AC-GAP-03 For "Other" or "Prefer not to say", calorie targets use the average of the female and male formulas, and the screen says so.
- AC-GAP-04 Cook stars are 1 to 5 and optional. The cook never sees a single customer's stars (009's rule for ratings).
- AC-GAP-05 Removing a fast day is refused after that day's change cut-off. The customer is told the dishes were not replanned, and the meals are checked for safety again.
- AC-GAP-06 Only the household owner reads or writes the address. A cook reads it only after accepting the home (002, AC-RLS-04).
- AC-GAP-07 All new columns are covered by row-level security tests and by export and delete (013).

## Not covered
Needs things from the product owner, not code: the payment-method "Change" and invoice download (payment gateway keys and invoice details), dish photos (image files), "Next upcoming date" having dates (festival entries in `fasting_calendar`), and the Pantry "..." menu (the board does not say what it holds). The AI assistant and photo boards are spec 014.

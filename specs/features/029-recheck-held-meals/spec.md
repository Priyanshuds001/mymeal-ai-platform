# Spec 029: re-check held meals after a change to health answers

Status: approved as written (a meal that passes is released automatically). Request: "Write it up".

Adds to specs 006 (plan review), 008 (cook app), 026 and 027 (safety fixes).

## Problem

When a household's health answers change, coming meals in a confirmed week that were checked before the change are hidden from the cook
(AC-PLN-24, AC-ONB-26). Seen on 23 December 2026: a profile saved at 4:38 pm held that day's snack and dinner.

- The only thing that checks a meal again is a swap or a new plan.
- Swaps closed at 6 pm the evening before when this was written. Since 26 Dec 2026 a held dish can also be swapped on the day, until the cook's visit starts (006 AC-PLN-51).
- The customer's Home still shows the meal as next, with the cook's name. Nothing says it will not be cooked.

## What changes

The server checks the held meals again with the same safety rules that made the plan (`validateMeal`), straight after the change. Meals
that pass go back to the cook. Meals that fail stay held, and the customer is told.

## Acceptance criteria

- **AC-RCK-01** After health answers are saved, by the customer or by staff, every held meal from today onwards is checked against the
  answers as they are now: allergies, diet, fasting and amounts.
- **AC-RCK-02** A meal that passes for everyone eating it is marked as checked and is shown to the cook again. Its dish and portions do
  not change.
- **AC-RCK-03** A meal that fails for anyone stays held.
- **AC-RCK-04** Nothing is released, and the week stays held, when anyone eating has no consent, when the week is waiting for a
  dietitian, or when the change adds a reason for dietitian review that the week was not approved with (condition, medicine, pregnancy,
  breastfeeding, child).
- **AC-RCK-05** If the answers, fasts or consent change while the check runs, nothing is released and the check runs again (as AC-SF2-03).
- **AC-RCK-06** If the check cannot run or fails part way, meals stay held. It is run again when the customer next opens Home.
- **AC-RCK-07** Only the server can release a meal. No app or signed-in user can mark a meal as checked.
- **AC-RCK-08** A held meal on the customer's Home says it is waiting and will not be cooked yet. It is not shown as kept. When swapping
  is still open it offers Change; after that it offers contact with support.
- **AC-RCK-09** A meal for today or tomorrow that stays held appears to staff, with the home code and meal, and no health detail.
- **AC-RCK-10** The cook is told a meal is back or held by dish and time only, never why.
- **AC-RCK-11** Each release and each refusal is written to the validation log.

## How it fits

- The check is the existing `validateMeal` in `lib/domain/safety.ts`. No second copy of the rules.
- One server-only database function releases a list of meals, and refuses if `household_health_stamp` no longer matches.
- Meals already held are checked the same way the first time the customer opens Home after this ships.

## Tests first

- Unit: a change that affects no dish releases all meals; a new allergy releases only the meals without it; a new condition releases none.
- Database: a signed-in user cannot release; a stale stamp is refused; released meals appear in `cook_meals`.
- On screen: the held note on Home, and the meal returning on the cook's Today.

## Not covered

- Portions are not worked out again, so a change in weight, height or goal takes effect from the next plan.
- A meal that fails is not replaced automatically.
- The design file has no board for the held note. It would use the style of the existing Home cards.


# 026 Safety and security fixes

Five gaps found by the full scan of 22 December 2026. **Approved:** "Fix all five".

## Acceptance criteria

| Id | Criterion |
| --- | --- |
| AC-SF-01 | While a cook name is locked, waiting for an admin reset, or switched off, the right PIN and a wrong PIN get the same answer, "wrong". This replaces the separate replies in AC-AUTH-17, 18 and 20. |
| AC-SF-02 | The cook app's wrong-PIN message also says to wait 15 minutes after 5 tries, or ask the admin team. |
| AC-SF-03 | A typed condition or dislike that speaks of an allergy, intolerance or coeliac disease blocks the foods it names. If it names none we know, every dish is blocked until an admin matches it (as SAF-12). |
| AC-SF-04 | A dish with more of an ingredient in one serving than the limit for it is refused. A dish with no limit of its own is limited to 400 g of one ingredient. |
| AC-SF-05 | A plan with a day under three quarters of a person's calorie target (half on a fasting day) waits for a dietitian. |
| AC-SF-06 | When a condition, pregnancy or breastfeeding is added, or an age becomes under 18, every open plan with meals still to come for that person is held for a dietitian, as for a new medicine. |
| AC-SF-07 | The plan review page shows, for each meal, the ingredients with grams in one serving, and each person's portion and calories. |

## Needs a dietitian

The limits in AC-SF-04 and the shares in AC-SF-05 are cautious defaults chosen by the developer, not clinical values.

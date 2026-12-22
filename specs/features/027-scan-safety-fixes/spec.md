# Spec 027: the remaining safety and security items from the full scan

Status: built. Request: "Fix them".

Adds to specs 003 (sign-in), 008 (cook app) and 026 (safety fixes). No screen changes.

## Acceptance criteria

- **AC-SF2-01** A pregnant or breastfeeding person gets no calorie cut, whatever goal was picked.
- **AC-SF2-02** AI recipe text that names a food the dish does not list is dropped, including common Hindi and regional names in Latin
  letters, hyphenated words and words split by hidden characters. Text in another script is dropped, because it cannot be checked.
- **AC-SF2-03** If a household's health answers, fasts or consent change while its plan is being made, the plan is not saved.
- **AC-SF2-04** A fast added after planning takes back from the cook any coming meal that breaks it, and cancelling the fast gives the
  meal back. Swaps know about the later fast.
- **AC-SF2-05** The cook's dish check never clears some people and not others for a health reason: if anyone in the home needs review,
  nobody is shown as cleared. A dish that breaks someone's allergy, diet or fast is still refused by name.
- **AC-SF2-06** A staff edit to a member's health answers or fasting days is written to the audit log with who, whom and why, never the
  answers.
- **AC-SF2-07** A phone a cook has signed in on keeps working when someone else locks the cook's name. That phone has its own five
  tries, and a new PIN forgets every phone. Limits for unknown phones are unchanged.

## Not covered

- A cook on a new phone can still be locked out by someone who knows the name. An admin reset clears it.
- Calorie minimums for children and teenagers, and any change to targets in pregnancy beyond removing the cut, need a dietitian.
- The food word lists cannot be complete. A dietitian's review of AI dishes is still needed.

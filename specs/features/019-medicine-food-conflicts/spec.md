# 019 Medicine and food conflicts

Status: Approved (2026-12-22), with the defaults under Open questions
Covers: SAF-05, SAF-06, FR-ADM-18, and the SRS profile rule "Medical conditions and medicines: dietitian review and the rules for
each condition". The SRS has no rule ID of its own for a medicine and food conflict; the rule "Block medicine and food conflicts" comes
from admin board 86.
Builds on 001 (safety core), 004 (health answers), 005 (generator), 006 (swaps, confirm, review), 011 (item swaps), 016 (cook dish
checks), 017 (plan review screen), 018 (AI configuration). Changes 001: AC-TGT-05 and AC-GATE-02 also count a listed medicine.

## The gap today
- The medicines a person types ("Medicines or supplements", free text, split on commas) are saved.
- No rule reads them. `validateMeal` checks allergens, diet and fasting only. `Person` has no medicines field.
- A person with a medicine and no condition gets no dietitian review, and their plan can be confirmed by the customer.

## What this delivers
Two protections, built so the first works before any clinical data exists.
1. **Review:** every plan for a person who lists a medicine or supplement waits for a dietitian.
2. **Block:** foods that a dietitian-signed list says to avoid with a medicine are kept out of plans and swaps, with no override.

The app never makes up, guesses or generates an interaction. Only the signed list counts, never AI text.

## The medicine list
- AC-MED-01 Each entry has the medicine's name, other names (brands, spellings), one outcome, the source it was taken from, the name of
  the dietitian who signed it and the date. Outcomes: **no food conflict**, **avoid** (ingredients or food groups), or **dietitian must
  check** (anything a meal block cannot express, such as amount or timing).
- AC-MED-02 An entry with no signature or no source is not used. Its medicine counts as not recognised.
- AC-MED-03 The list has a version. It is changed only by a reviewed change to the project, never from an app screen. When it changes,
  upcoming meals of people with a listed medicine need a new check before they can be confirmed, resumed or swapped.
- AC-MED-04 A typed medicine is recognised only when the whole entry equals a name or other name, ignoring case, extra spaces and
  punctuation. No part match and no near match. "None", "nil", "no", "na" and "n/a" on their own mean no medicine.
- AC-MED-05 If the list cannot be read, every medicine counts as not recognised. An empty list is valid and does the same.

## Part A: review (build first; needs no clinical data)
- AC-MED-06 A person with at least one medicine or supplement is medically flagged, whether it is recognised or not. The plan is saved
  as `pending_dietitian_review` with the reason "medicine or supplement".
- AC-MED-07 A medicine that is not recognised never stops a plan being made. The other rules apply, and the reviewer is told which
  entries the list does not know.
- AC-MED-08 The flag is worked out again at every change, not only when the plan is made. A medicine added after a plan exists puts
  every plan with upcoming meals for that person, confirmed ones included, back to `pending_dietitian_review`. The cook does not see it
  again until it is approved (SAF-05, 06; AC-ONB-26).
- AC-MED-09 A swap or portion change on such a plan returns it to review (AC-PLN-23). The database enforces this, not only the screen.
- AC-MED-10 When this ships, existing open plans of people who already list a medicine are put in review the same way.

## Part B: block (build when a signed list exists)
- AC-MED-11 New rule `MED` in the safety core: an ingredient on a person's avoid list blocks the meal for that person. A shared meal is
  checked against every eater (SAF-14). Fasting never relaxes it.
- AC-MED-12 For a person whose medicine has an avoid list, an ingredient that is not in the verified database blocks the meal. It is
  never assumed safe (as SAF-02).
- AC-MED-13 No customer, cook, admin or dietitian setting overrides a `MED` block. A wrong entry is fixed by changing the signed list.
- AC-MED-14 **Planner:** a blocked dish is asked for again, then the plan is rejected and queued, as for other rules (005). The
  built-in engine does not offer a blocked dish.
- AC-MED-15 **Dish swaps and portions:** options are filtered by the rule, and the rule runs again when one is chosen. The medicines
  used are the ones saved now, not the ones saved when the plan was made.
- AC-MED-16 **Grocery item swaps (011):** a substitute must pass for every eater in every remaining meal. A medicine change after the
  offer makes the offer invalid (today this check does not look at medicines).
- AC-MED-17 **Cook dish check and suggestions (016):** a blocked dish is shown as not suitable and is never suggested. A dish for a
  person with an unrecognised medicine stays "not cleared". The words name no medicine and no health fact.
- AC-MED-18 **Re-check:** after a medicine or list change, upcoming meals are checked again. A meal that breaks the rule counts as an
  open unsafe flag: the plan cannot be approved or confirmed. The reviewer rejects it with a note and a new plan can be made.
- AC-MED-19 Every block is written to the validation log with rule `MED`, person and ingredient. The medicine's name is not logged.

## Part C: what people see
- AC-MED-20 **Customer, plan:** "Waiting for a check by our team" as for other flagged plans, with Confirm week disabled. Rejection
  shows the dietitian's note.
- AC-MED-21 **Customer, safety line:** "Safety checks passed" never claims medicines were checked while any entry is unrecognised or has
  no signed outcome. A person with a medicine sees: "Ask your doctor or pharmacist about food with your medicines. Our check does not
  replace their advice." The app shows no text about what a medicine does or which food it clashes with (SAF-07).
- AC-MED-22 **Customer, health form:** under "Medicines or supplements": "A dietitian will check your plan before you can confirm it."
  Shown before saving.
- AC-MED-23 **Admin, plan review:** each medicine shows one of: "no food conflict", "avoids: ...", "dietitian to check", or "not in our
  list: check by hand". Meals that break a rule are marked. Approve is refused, by the server too, while one is marked.
- AC-MED-24 **Admin, AI configuration:** the row "Block medicine and food conflicts" never has a control to turn it off. With no signed
  list it shows off: "No signed list yet. Every plan with a medicine goes to a dietitian." With one, and Part B built, it shows on:
  "N medicines, signed by NAME on DATE". The database refuses any attempt to turn it off (AC-ADX-15).
- AC-MED-25 Medicine names appear only where health details already do: the person's own household and staff with health access, each
  staff read audit-logged. Never to the cook, in a notification, URL or export line outside the person's own data export.

## Out of scope
Drug with drug interactions; dose, timing or quantity advice; reading prescriptions or photos; spelling correction or an outside drug
service; an admin screen to edit the list; telling a customer to change a medicine; food a customer logs or photographs (009, 014).

## Needs from you
1. **A dietitian** who signs each entry and reviews the flagged plans. Without one, plans for anyone with a medicine stay waiting.
2. **The data source** for interactions: which reference the dietitian works from, and that you have the right to use it. None is
   chosen here, and no interaction is written into this spec or the code.
3. **The dietitian's sign-off** of the first list, with every ingredient and food group it blocks checked against our ingredient data.
   Today's ingredient data is a development sample.
4. Which medicines to cover first (for example, those your first customers typed).

## Open questions (default used if you just approve)
1. Do supplements (vitamin D, iron) also need review? Default: yes. The box takes both and we cannot tell them apart without the list.
2. May a recognised "no food conflict" medicine skip review? Default: no. The SRS asks for review for medicines.
3. After a new medicine, hold the whole confirmed week or only the meals that break a rule? Default: the whole week (SRS 7.2).
4. Tell the customer that a dish was left out because of a medicine? Default: no; the dietitian explains in their note.
5. Build Part A now and Part B when the list is signed? Default: yes.

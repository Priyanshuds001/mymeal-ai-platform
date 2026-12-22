# 023 Controls that do what they say

Status: Built 2026-12-22. Approved with the default decisions.
Builds on 011 (family link, AC-FAM-04), 013 (Home, Privacy, AC-ACC-25 and 26), 006 (changing a meal). From the customer audit, item 10.

## The problem, as the code stands
- **Accept** on Home only changes the button to "Kept". Nothing is saved; leaving the screen forgets it.
- **Family dish choice:** nothing in the app ever sends menu options, and a choice, once stored, changes no meal. The family page says
  the cook will see it.
- **Share allergy notes with my cook:** the setting is saved and nothing reads it. No free-text note reaches a cook at all.
- Messages say "Your cook has been told" when no cook is assigned.
- A new person shows "Plan ready" before any plan includes them.

## Accept
- AC-ACP-01 Accepting a meal is saved. It shows "Kept" on every device and after reopening.
- AC-ACP-02 Accept changes nothing about what is cooked. If the dish is changed later, "Kept" is cleared.
- AC-ACP-03 Only the home's owner can accept its meals.

## Family dish choice
- AC-CHO-01 On a home's Family link page, staff pick an upcoming meal and send 2 or 3 dishes: the current one and safe alternatives
  from the same rules that "Change" uses. Nothing is typed by hand, and nothing is sent without a person pressing send.
- AC-CHO-02 When the family chooses, the meal becomes that dish, checked again for every eater at that moment. The cook, the
  customer and the grocery list see the new dish.
- AC-CHO-03 A choice is refused after 6 pm the day before, or if the dish is no longer safe, and the page says so.
- AC-CHO-04 The customer changing the meal themselves closes the options.
- AC-CHO-05 Options and choices are logged, with no health detail.

## Note for my cook
- AC-NOTE-01 Under the switch, the customer can write one note for the cook, up to 200 characters.
- AC-NOTE-02 The assigned cook sees it on the visit, after accepting the home, only while the switch is on.
- AC-NOTE-03 The avoid list is always shown to the cook, whatever the switch says (unchanged).
- AC-NOTE-04 The note goes nowhere else: not to the family page, WhatsApp, notifications or the AI model. It is in the export and
  erased on deletion (022).

## Truthful messages
- AC-MSG-01 "Your cook has been told" appears only when a cook is assigned; otherwise the message says just what was done.
- AC-MSG-02 "Plan ready" appears only when a current plan includes that person.

## Changes to your design (need your yes)
- A **note box** under "Share allergy notes with my cook" (customer) and the note on the cook's visit screen.
- A **"Send dish choices"** card on the admin Family link page. The design lets a home choose but shows no way to send options.

## Decisions for you (defaults used unless you say otherwise)
1. **Accept:** save it and change nothing else (default), or remove the button.
2. **Cook note:** add the note box (default), or hide the switch until notes exist.
3. **Who sends dish choices:** staff press send (default). Sending on its own is not included.

## Tests first
Database and code tests for every item, on made-up homes in rolled-back transactions.

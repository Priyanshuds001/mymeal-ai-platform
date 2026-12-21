# 011 Groceries, Pantry, unavailable items and the family page
Status: Approved (22 Dec 2026, by the product owner, with every open question using the stated default; nothing is built from it yet). WhatsApp sending waits for a provider (Needs from you).
Covers: FR-GRO-01, 02, 03 (P2), FR-GRO-04 (P3, the Pantry's stock and expiry part), FR-ADM-23 (P1, Unavailable items), FR-ADM-26 (P1, the family link), FR-FAM-01 to 04, and the customer half of FR-COOK-27 (the cook's stock check feeds the Pantry).
Builds on 001 (the safety rules, used to check every swap), 002 (tables, row-level security), 003 (roles; the admin right "Send WhatsApp to customers"), 004 (household, members, WhatsApp number), 006 (the plan and its notices), 007 (the complaints queue, audit, family link and WhatsApp left here), 008 (the cook's stock step saves `stock_levels`), 009 (ratings) and 012 (the native Customer app).
Not covered: sending WhatsApp itself (needs a provider, see Needs from you), cook payouts, grocery spend and budget tracking, expiry dates beyond a simple "use by" note (P3), and the AI assistant and photo questions (P3).

## What this delivers
A customer sees **This week's list**: every ingredient the confirmed meals need, with quantities, split into what to buy and what is already in the Pantry. Each item can be marked bought or **Unavailable**. An unavailable item gets a **safe swap**: a substitute the safety rules have checked against every person in the home. The customer answers **Use tofu** or **Keep paneer**, or the admin sends the same question on WhatsApp and the reply YES or NO does it. The **Pantry** shows what is at home (In stock, Low, Out) from the cook's stock check, and Low or Out items can be added to the list. The **family page** is a no-sign-in link for the household's family: today and this week's meals with the cook and status, choosing between menu options, rating, and reporting a problem. It never shows health details.

Safety stays the first rule: a swap is a plan change, so it is **validated like any plan** (001) and never reaches a cook or a bill unless it passes. The phone shows the result; it does not decide it.

## Shape
- `lib/groceries/` (pure TypeScript, no I/O, tested first):
  - `list.ts`: adds up ingredients over the confirmed meals of a week (recipe ingredients times each person's portion), rounds quantities to buyable units, and groups them (Vegetables, Dairy and protein, Pantry) in the design's order.
  - `status.ts`: item states (to buy, ready, bought, unavailable, swapped) and the allowed moves; "2 of 7 ready" and "5 items left to buy" are computed here.
  - `swap.ts`: proposes substitutes for an unavailable ingredient from the verified ingredient table, then runs 001's allergen, diet, fasting and nutrient checks for **every person who eats the meal**; a swap that fails for anyone is not offered. It returns the reason line ("Allergen check passed, protein 33 g per serving").
  - `pantry.ts`: stock levels (In stock, Low, Out) from the cook's jar levels, the counts, and which items can be added to the list.
- `lib/family/` (pure): what a family page may show (an allow-list of fields, so health data cannot leak by omission), the abilities a link has, and link validity.
- `db/migrations/NNNN_groceries_family.sql` (next free number when built): `grocery_lists` and `grocery_items` (SRS section 8), swap proposals, `stock_levels` use (from 008), `family_links` (home, token hash, abilities, expiry, active), `family_choices` (menu option picked), a `whatsapp_messages` outbox, and audited functions for each action. Row-level security: a customer reads and writes only their own household's list; the family link has no sign-in, so it works only through a few server-checked functions and never through tables.
- Server routes (Next.js): the family page reads and writes only through routes that check the link token; the WhatsApp webhook (later) takes YES or NO.
- Screens: native Customer app (Groceries, Pantry), Family page (three boards: Meals, Choose a menu, Report a problem; opened from the link in a browser, as the design shows it), Admin web (Unavailable items, Family link on the Home page).

## Acceptance criteria
### A. The grocery list (FR-GRO-01, 02)
- AC-GRO-01 **Groceries** shows "This week's list", the count "n of m ready", the household size and week ("For 3 people · 21 to 27 Dec"), who buys ("Bought by: you"), and items grouped as in the design with a quantity each. The list is built from the **confirmed** plan only; an unconfirmed week shows "Confirm your week to see the list".
- AC-GRO-02 Quantities add up across every meal and person in the week, in a base unit, and are shown in buyable units (g to kg, ml to litres). A test checks a known week against hand-added totals. An ingredient already in stock at the Pantry (In stock) is listed under Pantry and not under "to buy".
- AC-GRO-03 Each item can be marked **ready** (bought or at home) or **Unavailable**; the footer "5 items left to buy" and "2 of 7 ready" update. Changing a meal on the plan updates the list for the changed meals only, and never removes an item the customer already marked bought.
- AC-GRO-04 **Send list to cook** tells the cook which items are ready (an in-app notice, and the cook's visit shows it). It can be sent more than once; the latest list wins. The customer buys the groceries; the platform does not (Open questions).
- AC-GRO-05 A household with no confirmed plan, or no consent, sees a plain reason and no list. A failed load shows a plain sentence and keeps the last list.

### B. Unavailable items and the safe swap (FR-GRO-03, FR-ADM-23)
- AC-UNA-01 Marking an item **Unavailable** shows "Paneer is unavailable." with a **suggested swap**, quantity, and the check result ("Allergen check passed, protein 33 g per serving") and two buttons, **Use tofu** and **Keep paneer**.
- AC-UNA-02 The swap is chosen by `swap.ts` from verified ingredients and **checked against every person who eats the meal** (allergens, diet, fasting day, medical limits, protein and calorie targets within the 001 tolerance). If no swap passes for everyone, no swap is offered and the screen says "No safe swap found. Your cook and our team will be told." and an admin is notified (AC-UNA-06).
- AC-UNA-03 **Use tofu** changes the plan's meal (a normal plan change: re-validated by the server before it is saved, logged, and the cook told after confirmation, as in 006) and the grocery list (paneer off, tofu on, new quantity). **Keep paneer** keeps the item and marks it "still needed". Nothing changes until one is tapped.
- AC-UNA-04 A swap that fails the server's re-check at save time is refused with a plain sentence and the plan and list are unchanged. The phone's check is only a preview.
- AC-UNA-05 A swap needs the dietitian gate (006) only if the changed meal would itself have needed it; otherwise it is applied directly after the customer's yes.
- AC-UNA-06 **Unavailable items (admin).** Lists items marked unavailable across homes, the homes affected, and the safe swap for each (checked for every person in each home). An admin can **send a message** to the affected homes. The admin sees which homes answered YES, NO or nothing. Health details are not shown on this screen (007 AC-ADM-26). Opening it needs the right "Send WhatsApp to customers" (003).
- AC-UNA-07 **WhatsApp reply.** A YES reply applies the swap exactly as Use tofu does (AC-UNA-03, including the server re-check); a NO reply keeps the item. A reply that is neither, or a second reply, changes nothing. A reply from a number that is not the home's WhatsApp number is ignored and logged. Homes with no WhatsApp number get the same question as an in-app notice and answer it with the two buttons.
- AC-UNA-08 Messages go out only through the outbox table; each message records home, item, swap, sender, time, and the answer. The text names no health detail. Until a WhatsApp provider is connected the send button is shown as "Not connected yet" and the in-app notice is used for every home (Needs from you).

### C. The Pantry (FR-COOK-27, FR-GRO-04)
- AC-PAN-01 **Pantry** shows "At home · Checked 17 Dec by Sunita", counts (In stock, Low, Out), filters (All, Low, Out), and each item with what is left ("150 ml left", "None · needed for upvas") and its state.
- AC-PAN-02 The data is the cook's latest **stock check** (008 AC-COOK-30: Finished, Almost gone, Low, Half, Full), mapped to the customer's three words: Finished is Out, Almost gone and Low are Low, Half and Full are In stock. The screen says who checked and when. A home never checked shows "Your cook has not checked the kitchen yet."
- AC-PAN-03 "Your cook checks the kitchen at each visit." The customer cannot edit what the cook recorded. They can add Low and Out items to the grocery list with **Add**, or **Add n items to groceries** for all of them; adding twice adds once.
- AC-PAN-04 An item "needed for upvas" or for a person's fasting day is flagged as such (006 and 004 fasting rules), so a missing fasting-day ingredient is visible before the day.
- AC-PAN-05 (P3) A simple "use by" note on a staple, entered by the customer or cook, shown on the item. No expiry alerts in this spec.

### D. The family page (FR-FAM-01 to 04, FR-ADM-26)
- AC-FAM-01 An admin **makes, changes or turns off a family link** for a home (Home page). The link carries a random token (at least 128 bits); only a **hash** is stored. Changing the link makes the old one stop working at once. Every make, change and turn-off is audited without health details.
- AC-FAM-02 Opening the link needs no sign-in. A wrong, turned-off or expired link shows "This link is not working. Ask your family for a new one." and nothing else, with the same answer for "wrong" and "turned off" so the page does not confirm which homes exist. Requests are rate-limited per link and per address.
- AC-FAM-03 **Meals** shows the date, the family name, Today and This week, and for each meal the slot, the cook's first name, the dish and its serving line, and the status (Served, Upcoming, Skipped) with **Rate**. It never shows health details, weights, medical issues, allergies, targets or calories (FR-FAM-01). A test checks the page's data function returns only the allow-listed fields.
- AC-FAM-04 **Choose a menu.** When an admin sends menu options for a meal, the page shows "Choose your dinner", the options with a short line each and "Both are checked against your food rules." The family picks one and taps **Send my choice**. The choice is stored once per meal (a second choice replaces the first until the cook starts), the cook sees it on their meal, and the options were validated against every person's rules before they were sent (001). The family cannot add a dish of their own.
- AC-FAM-05 **Rate** uses 009's one-rating-per-meal rule and the same reaction-word check; a rating from the family link is marked as coming from the family link.
- AC-FAM-06 **Report a problem** has the choices Food was late, Quality, Something missing, Other, a meal, a message, and an optional photo (the photo follows the privacy rules of 013 once built; until then the button explains). The report goes to the **Complaints queue** (007) as a normal complaint marked "family link", with the same safety clock and reaction-word rule as 013. The page says "You do not need to share any health details."
- AC-FAM-07 An admin can switch each ability on or off for a home (view meals, choose menus, rate, report, message the kitchen) and turn the whole link off (FR-FAM-04). A switched-off ability disappears from the page and its server route refuses.
- AC-FAM-08 A family link **expires** after the number of days in a setting (default 90) and an admin can renew it; the link is tied to one home and shows no other. The page shows nothing that lets the holder reach the customer's account.
- AC-FAM-09 The page is readable at 375 px wide, works with a screen reader and large text, and shows a plain message when a request fails or is slow; a double tap acts once.

### E. Safety, privacy and the screens
- AC-GRO-06 No screen or message of this spec shows health details to a cook, to the family link, or in a WhatsApp message. Allergens appear only as "Allergen check passed" or as the name of the avoided item, never as a person's condition.
- AC-GRO-07 The customer screens (Groceries, Pantry) and the family and admin screens match the design file's boards; each is 375 px wide on a phone, has screen-reader labels and works with large text. A slow or failed action shows a plain message and changes nothing; a double tap acts once.

## Order of building
1. Rules and tests: `lib/groceries` and `lib/family`, then the database and its SQL test (grocery items, swap re-check, family link functions, choices).
2. Customer screens: Groceries, then Pantry (the cook's stock step is read from `stock_levels`; until spec 008 is built the Pantry shows "not checked yet" and a test fixture proves it).
3. Family page and the admin family link.
4. Admin Unavailable items; WhatsApp sending waits for a provider.

## Needs from you
- A **WhatsApp provider** (for example the WhatsApp Business Platform or a partner) with approved message templates and the number the replies come to. Until then the in-app notice is used.
- Who **buys** groceries and how it is paid for (the SRS leaves this open): the default here is that the customer buys and the cook confirms what is in the kitchen.
- How long a family link lasts and how it is protected from being forwarded (the SRS leaves both open): the default here is 90 days, a random token, and an admin who can renew or turn it off. Forwarding cannot be prevented by a link; the page shows no health detail for that reason.
- The **buyable units and rounding** for each verified ingredient (for example paneer in 100 g packs).
- The text of the WhatsApp question and the YES/NO wording, in English, Hindi and Marathi.

## Open questions (defaults used)
- Does the grocery list include oil, salt and spices? Default: yes, under Pantry, only when the Pantry says Low or Out.
- Does the cook's stock check overwrite the customer's own "bought" ticks? Default: no; the newest event for an item wins and both are kept in history.
- Can a family member see the cook's full name or phone? Default: first name only, no phone.
- Is a swap allowed across meals of the week at once? Default: one meal at a time, as in the design.

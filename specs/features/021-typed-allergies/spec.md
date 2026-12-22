# 021 Typed allergies: match them so the home can get a plan

Status: Approved 2026-12-22. Built.
Builds on 001 (SAF-02, SAF-12), 004 (AC-ONB-13), 006 (review), 007 and 017 (admin screens).

## The problem
A customer can type an allergy that is not one of the seven picks. A few known words ("cashew", "til") are matched at once. Any
other entry is held, every dish fails the check for that person (SAF-12), and no plan can be made for the home. The database can
already match a typed entry to allergen tags (`admin_map_allergy`: dietitian or super admin, reason, consent, audit), but no
screen calls it. Some allergies also fit no tag at all (brinjal, kiwi), and for those there is no way forward.

## What this delivers
1. A list of typed allergies waiting to be matched, for a dietitian or super admin.
2. Matching to allergen tags (exists in the database).
3. Matching to single ingredients, for allergies that fit no tag.

## Screen (not in your design file)
The design has no screen for this. It only says the customer "may" be asked to confirm a typed allergy, and that a typed allergy
is excluded from every plan. Proposal: one card, **"Typed allergies to match"**, on the existing **Flagged plans** page, built from
the same card, table and buttons as that page. Each row shows the home code, the person's first name, the typed words and the
severity, with tag picks, an ingredient picker, a reason box and "Match". The card is hidden when nothing is waiting.

## Acceptance criteria
- AC-ALG-01 Only a dietitian or super admin sees the list or matches. The database decides this, not the screen.
- AC-ALG-02 Opening the list is written to the health-data audit log. It holds no phone, address or other health detail.
- AC-ALG-03 A person without consent on record is not listed.
- AC-ALG-04 A match needs a reason and at least one tag or ingredient. An unknown tag or ingredient is refused; nothing changes.
- AC-ALG-05 A matched ingredient is blocked for that person in every plan, swap, recipe and cook check, like an allergen.
- AC-ALG-06 There is no "ignore" or "not an allergy". An entry stays held until it is matched.
- AC-ALG-07 After matching, plans already made for that person are checked again (AC-PLN-23, AC-ONB-26).
- AC-ALG-08 The customer's profile shows the words they typed, no longer "we will check this with you".
- AC-ALG-09 A cook sees only the word to avoid (as today, AC-COOK-02), never the reason or who matched it. (Corrected while building:
  the draft would have hidden an unmatched word from the cook, which is less safe than today.)
- AC-ALG-10 The AI model is sent the blocked ingredients of a person as ingredients to avoid, with no name (020).

## Limits
- Matching is only as good as the ingredient list's allergen declarations, which no one has verified yet.
- With the current sample dish list, blocking a common ingredient such as onion leaves too few dishes for a full week, and no plan
  is made. A Jain adult taking all four meals has the same problem.
- Editing food and health shows "None" picked when the only allergy is a matched ingredient; the block still applies.
- Nothing tells the customer that a match is done; notifications for this are not part of this spec.

## Needs from you
A dietitian account to do the matching. Until then the super admin can.

## Tests first
Database test for 01 to 04, 06 and 07; safety-core tests for 05; request test for 10; screen checked in the browser.

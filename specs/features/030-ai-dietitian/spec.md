# 030: The AI works as the dietitian (tools and follow-up questions)

Status: draft, waiting for the owner. Extends 020; its privacy and safety rules stay.

## What the owner asked

The AI plans each person's diet from what it has collected, works out what that person needs, uses tools to get information, asks
for what onboarding did not collect, and only that diet is suggested in the week plan.

## Today (checked 23 December 2026)

One model call returns dishes. No tools, no questions, off by default. A fixed dish list plans when the model is off or fails, and
nothing tells the customer which of the two planned.

## Behaviour

Tools (run inside the server, no database or network access of their own):
- AC-DIE-01 `get_targets(person)`: calories, protein, carbohydrate, fat and limits, worked out by code. The model never does this sum.
- AC-DIE-02 `find_ingredients(people, filter)`: only ingredients allowed for those people (allergy, diet, fasting).
- AC-DIE-03 `check_dish(lines, people, slot)`: rule violations and nutrition at the portion each person would get.
- AC-DIE-04 `ask_customer(person, questionId)`: asks one question from a fixed list. The model cannot word its own question.
- AC-DIE-05 `submit_plan(meals, reviewNotes)`: the only way a plan is returned. Every meal is still checked by the server (AC-MOD-07).

Questions:
- AC-DIE-06 Before planning, the server asks the required ones that are unanswered: pregnancy stage, months of breastfeeding, kidney
  stage or dialysis, kind of diabetes, any salt or fluid limit a doctor gave. The model may add others from the list: usual meal
  times, foods disliked, appetite, activity at work.
- AC-DIE-07 While a required question is unanswered no plan is made. The app shows the questions, then plans.
- AC-DIE-08 Every question offers "I don't know". That sends the plan to the human dietitian.
- AC-DIE-09 Answers are fixed choices, stored per person, readable and changeable by the customer, and included in export and delete.

Limits and privacy:
- AC-DIE-10 No name, contact, address, id, medicine name or typed text is sent, in a message or a tool result.
- AC-DIE-11 At most 8 tool rounds and 90 seconds for one plan. Each round counts towards the daily limit, and there is also a daily
  limit for the whole platform.
- AC-DIE-12 The human dietitian still approves every flagged plan. The model cannot clear a flag.

When the model cannot plan:
- AC-DIE-13 The customer is told the plan is being prepared, staff see which home is waiting, and the fixed dish list is used only if
  the plan is clearly labelled "Standard plan, not made by the AI dietitian". (Decision 1.)

## Decisions for the owner (my recommendation first)

1. Model unavailable: a labelled standard plan, or no plan until the model works.
2. Children: the model does not plan for under-18s until a dietitian has set child limits (as now), or it does with review.
3. The question screen and the AI consent step at onboarding are not on any design board. I would build them from the onboarding
   screens' existing parts.
4. Groq's free tier refuses a full week (8,000 tokens a minute). A paid tier is needed; `find_ingredients` also cuts the size.
5. Sending health answers to a provider outside India needs a legal check under the DPDP Act before real customers use it.

## Tests

A fake model drives the tool loop: each tool, a missing required answer, a tool round limit, an unsafe submitted dish, and a check
that no request or tool result holds a name, medicine or typed text. Then one paid full-week trial, read by a dietitian, before the
switch is turned on.

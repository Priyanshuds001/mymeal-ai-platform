# 030: The AI works as the dietitian (tools and follow-up questions)

Status: approved and built, 23 December 2026 (the owner: "use your recommendations"). Extends 020; its privacy and safety rules stay.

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
- AC-DIE-08 Every medical question offers "I don't know". These are asked only of people whose plan the human dietitian already checks,
  and the dietitian is shown each answer. The food-habit questions have no "I don't know".
- AC-DIE-09 Answers are fixed choices, stored per person, readable and changeable by the customer, and included in export and delete.

Limits and privacy:
- AC-DIE-10 No name, contact, address, id, medicine name or typed text is sent, in a message or a tool result.
- AC-DIE-11 At most 8 tool rounds and 90 seconds for one plan. Each round counts towards the daily limit, and there is also a daily
  limit for the whole platform.
- AC-DIE-12 The human dietitian still approves every flagged plan. The model cannot clear a flag.

When the model cannot plan:
- AC-DIE-13 The customer is told the plan is being prepared, staff see which home is waiting, and the fixed dish list is used only if
  the plan is clearly labelled "Standard plan, not made by the AI dietitian". (Decision 1.) A week with dishes from both says "Some dishes
  are from the AI dietitian. The rest are from our standard list."

## Decisions (the owner accepted the recommendations)

1. When the model cannot plan, the fixed dish list plans and the plan screen says "Standard plan, not made by the AI dietitian".
2. The model does not plan for under-18s. No questions are asked of a home the model will not plan.
3. The question screen and the AI consent at the last onboarding step are built from the onboarding screens' parts. Both show only
   when AI planning is switched on.
4. A paid Groq tier is needed for a full week. The owner buys it.
5. A legal check under the DPDP Act is needed before real customers' health answers are sent. The switch stays off until then.

Built limits: 8 model turns and 50 seconds per plan; 20 turns a day per home and 500 for the platform (`ai_settings`).

## Tests

A fake model drives the tool loop: each tool, a missing required answer, a tool round limit, an unsafe submitted dish, and a check
that no request or tool result holds a name, medicine or typed text. Then one paid full-week trial, read by a dietitian, before the
switch is turned on.

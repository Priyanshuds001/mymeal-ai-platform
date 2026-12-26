# 020 AI model planner (the AI as dietitian, with a human dietitian over risky cases)

Status: Approved 2026-12-22. Building.
Covers: the language-model adapter that 005 deferred (005b). Builds on 001 (safety rules), 005 (engine interface and checks),
006 (dietitian review), 018 part D (AI settings) and 019 (medicines).

## What this delivers
A real AI model plans the week's meals the way a dietitian would: for this person's targets, diet, allergies, conditions, fasting,
likes and cuisine. It plugs in behind the existing `AiEngine` interface, so every check that applies to today's rule-based engine
applies to it unchanged. A human dietitian still approves every flagged plan.

**Who decides what**
| | Decided by |
|---|---|
| Which dishes, ingredients, amounts and method | the AI model |
| Calorie targets, allergen and diet blocks, nutrition figures | code (001, 005), never the model |
| Whether a flagged plan may be cooked | a human dietitian |

## Shape
- `lib/ai/model/` a second `AiEngine`: builds the request, calls the model, returns output in the existing schema.
- `lib/ai/model/request.ts` the only place that decides what leaves the platform (pure, tested).
- `generate-plan.ts` is not changed to suit the model (AC-AI-07).
- A migration for the on/off switch, the dietitian notes and the usage record.
- Provider: **Groq** (your choice, 2026-12-22), model `openai/gpt-oss-120b` with strict JSON output, called from the server only.

## Acceptance criteria
### What the model is told (privacy)
- AC-MOD-01 A request holds no name, phone, email, address, household code or database id. People are "person 1", "person 2".
- AC-MOD-02 It holds only what planning needs: age, sex, targets, diet, allergies, conditions, pregnancy or breastfeeding, fasting,
  dislikes, cuisine, spice, oil, budget, stove. No weight history, no chat text, no medicine names (019).
- AC-MOD-03 Text the customer typed is never sent. The model is told only that there is an unlisted condition (changed 23 December 2026:
  typed text can hold a name, a number or a medicine).
- AC-MOD-04 No request is made for a person whose latest consent does not cover AI processing by an outside provider. The consent
  wording names this and gets a new version. Until then that household is planned by the rule-based engine.

### What the model may return
- AC-MOD-05 Output is limited by a schema and then parsed by the 005 schemas. It may use only ingredient ids from the verified list.
- AC-MOD-06 A dish name or method that mentions an ingredient not in the dish's own list, including any allergen, is rejected.
  A cook follows the method, so it cannot say "garnish with peanuts" when the ingredient list has none.
- AC-MOD-07 Every meal passes `validateMeal` for every eater, or is asked for again, or the plan is rejected (AC-AI-10 to 12).
- AC-MOD-08 Text naming a diagnosis or treatment is rejected (AC-AI-08).

### The dietitian
- AC-MOD-09 Flagging is unchanged: the model cannot set, clear or influence `requiresDietitianReview` (AC-AI-21, 22).
- AC-MOD-10 For a flagged plan the model writes short notes: what it did for each condition and what the dietitian should check.
  They are labelled "written by AI, not checked", shown only on the admin review screen, and never to the customer or cook.
- AC-MOD-11 Changes to a flagged plan send it back to review (AC-PLN-23), whichever engine made them.
- AC-MOD-18 A plan with any dish made by the model waits for approval on the admin review page before the customer can confirm it, healthy
  adults included. The reason shown to staff is "planned by AI". When the rule-based engine made every dish, only AC-AI-21 decides.
  (Decided by the product owner on 26 December 2026.)

### When it fails
- AC-MOD-12 No key, a timeout, a provider error or a refusal falls back to the rule-based engine. The stored engine version shows
  which one planned. A refusal is read from the stop reason before any content is used.
- AC-MOD-13 Each call records model, prompt version, tokens, time taken and outcome, with no request or response text.
- AC-MOD-14 A limit on model calls per household per day. Over it, the rule-based engine plans.

### Switching it on
- AC-MOD-15 The model is off by default. Only a super admin turns it on (AI settings, 018), and the change is audited.
  The screen must follow the design file; if it has no control for this, I ask you before adding one.
- AC-MOD-16 Before it is switched on, it plans a fixed set of made-up households (allergies, diabetes, fasting, Jain, vegan, a child).
  The report shows blocked meals, rejected plans, time and cost. A dietitian reads a sample.
- AC-MOD-17 The key is read from the server's `.env.local` only, never sent to the apps and never logged.

## Cost, limits and data (from Groq's documentation, 2026-12-22; not measured)
`openai/gpt-oss-120b` is listed at $0.33 per million input tokens and $0.71 per million output tokens, so a week should cost a few
cents at most. The lowest rate limits shown (8,000 tokens a minute, 200,000 a day, apparently the free tier) look too small for a
full week in one request; those calls would fall back to the rule-based engine. Groq says it does not keep inference data by
default, may log it for up to 30 days for reliability or abuse checks, keeps customer data in the United States and offers Zero Data
Retention in Data Controls. The page does not say whether data is used for training: check the terms.

## Out of scope
Chat and photo (014), learning from what was eaten, the model choosing calorie limits, removing the dietitian.

## Needs from you
1. **A Groq API key**, which you put in `.env.local` yourself as `GROQ_API_KEY`. Turn on Zero Data Retention.
2. **A dietitian** to approve flagged plans, review the sample and set calorie minimums for children and the low-BMI rule.
3. **Consent and privacy wording**: health details would go to a provider outside India. Please have it checked under the DPDP Act.

## Decisions for you (defaults used)
1. Provider and model: Groq, `openai/gpt-oss-120b`.
2. Children: planned by the rule-based engine until a dietitian sets their limits.
3. Dietitian: stays for every flagged plan.

## Tests first
Request contents (AC-MOD-01 to 04), output rejection (05, 06, 08), fallback (12, 14) with a fake model client. No test calls the
real model; the 16 report is a separate script you run or approve, because it costs money.

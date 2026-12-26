// Spec 020, AC-MOD-01 to 03. The only place that decides what leaves the platform. Built field by field on purpose: a new field
// on Person is not sent unless someone adds it here. Names, ids, height, weight, medicines and typed text are never read into the payload.
import { calculateTargets } from "../../domain/targets";
import { validAnswer } from "../questions";
import type { Person, PlanRequest } from "../types";

export const PROMPT_VERSION = "dietitian-3";

const SYSTEM = `You plan Indian home meals the way a careful dietitian would, for a home cook to prepare.
Work like this. Call get_targets for each person, and find_ingredients for each group that eats together. Call check_dish when you
are unsure about a dish. Call ask_customer only when the answer would change what that person should eat; "answers" already holds what
they have told us. Finish by calling submit_plan once, with one dish for every requested slot and group of people, using only
ingredient ids that find_ingredients returned for them. Several tools may be called at once; you have few turns.
Amounts are for ONE reference serving. Portions are scaled by the platform, so aim near the calorie share of the slot.
Respect every allergy, diet, condition and fasting rule. Never name an ingredient in the dish name or method that is not in
that dish's ingredient list, including as a garnish or an optional extra. Make no medical claim.
List every ingredient the method uses, spices and salt too, with at most 1 g of salt or rock salt. Steam or boil sprouts, never serve them raw.
Vary the day: for one person, soya or tofu in one dish a day at most, and the same for paneer. Include a fruit on most days.
For diabetes or pcos leave out jaggery, sugar, sabudana, banana and potato. For cholesterol or heart leave out ghee, coconut, mutton
and paneer. For kidney keep protein near the target from get_targets, not above it. In pregnancy leave out papaya. When check_dish
returns "poorChoice", choose another dish if you can.
Never use an ingredient id listed in a person's "avoidIngredients" in a dish they eat.
In "reviewNotes", for anyone with a condition, pregnancy or breastfeeding, say in a short line each what you did for it and what a
dietitian should check. Use an empty list when nobody has one.
"hasUnlistedCondition" means a dietitian will look into something else about that person: keep their dishes plain and moderate.`;

export function buildModelRequest(req: PlanRequest, cuisines: string[], answers: Record<string, Record<string, string>> = {}) {
  const everyone = new Map<string, Person>();
  for (const s of req.slots) for (const e of s.eaters) if (!everyone.has(e.id)) everyone.set(e.id, e);
  const alias = new Map([...everyone.keys()].map((id, i) => [id, `person ${i + 1}`]));

  const payload = {
    people: [...everyone.values()].map((p) => ({
      person: alias.get(p.id)!,
      ageYears: p.ageYears,
      sex: p.sex,
      goal: p.goal,
      diet: p.diet,
      kcalPerDay: Math.round(calculateTargets(p).kcal),
      allergies: p.allergies.filter((a) => !a.allergen.startsWith("ingredient:")).map((a) => ({ allergen: a.allergen, severity: a.severity })),
      avoidIngredients: p.allergies.filter((a) => a.allergen.startsWith("ingredient:")).map((a) => a.allergen.slice("ingredient:".length)),
      conditions: p.conditions,
      pregnant: p.pregnant,
      breastfeeding: p.breastfeeding,
      // only that there is something else: typed words can hold a name, a number or a medicine (AC-MOD-01)
      hasUnlistedCondition: p.unmappedConditions.length > 0,
      // fixed choices only: anything that is not one of them is not sent
      answers: Object.fromEntries(Object.entries(answers[p.id] ?? {}).filter(([q, a]) => validAnswer(q, a))),
    })),
    cuisines,
    spice: req.defaults.spice,
    oil: req.defaults.oil,
    weeklyBudgetInr: req.defaults.weeklyBudgetInr,
    equipment: req.defaults.equipment,
    slots: req.slots.map((s) => ({
      day: s.day,
      slot: s.slot,
      people: s.eaters.map((e) => alias.get(e.id)!),
      fasting: s.eaters.filter((e) => e.fastingToday).map((e) => ({ person: alias.get(e.id)!, type: e.fastingToday })),
      packed: s.packed,
      avoidDishNames: s.avoidDishNames,
      preferHighProtein: s.preferHighProtein,
    })),
  };

  return { system: SYSTEM, payload, realId: new Map([...alias].map(([id, a]) => [a, id])) };
}

const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (...values: string[]) => ({ type: "string", enum: values });

/** AC-MOD-05: the shape the model is held to. The 005 schemas parse it again afterwards. */
export function outputSchema(ingredientIds: string[]) {
  return object({
    reviewNotes: { type: "array", items: { type: "string" } },
    meals: {
      type: "array",
      items: object({
        day: { type: "integer" },
        slot: oneOf("breakfast", "lunch", "dinner", "snack"),
        personIds: { type: "array", items: { type: "string" } },
        name: { type: "string" },
        method: { type: "string" },
        oilLevel: oneOf("low", "regular"),
        spice: oneOf("mild", "medium", "hot"),
        prepMinutes: { type: "integer" },
        packed: { type: "boolean" },
        lines: { type: "array", items: object({ ingredientId: oneOf(...ingredientIds), grams: { type: "number" } }) },
      }),
    },
  });
}

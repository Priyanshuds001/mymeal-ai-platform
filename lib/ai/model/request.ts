// Spec 020, AC-MOD-01 to 03. The only place that decides what leaves the platform. Built field by field on purpose: a new field
// on Person is not sent unless someone adds it here. Names, ids, height, weight, medicines and typed text are never read into the payload.
import { calculateTargets } from "../../domain/targets";
import type { Ingredient } from "../../domain/types";
import type { Person, PlanRequest } from "../types";

export const PROMPT_VERSION = "dietitian-1";

const SYSTEM = `You plan Indian home meals the way a careful dietitian would, for a home cook to prepare.
Return one dish for every requested slot and group of people, using only the ingredient ids listed.
Amounts are for ONE reference serving. Portions are scaled by the platform, so aim near the calorie share of the slot.
Respect every allergy, diet, condition and fasting rule. Never name an ingredient in the dish name or method that is not in
that dish's ingredient list, including as a garnish or an optional extra. Make no medical claim.
Never use an ingredient id listed in a person's "avoidIngredients" in a dish they eat.
In "reviewNotes", for anyone with a condition, pregnancy or breastfeeding, say in a short line each what you did for it and what a
dietitian should check. Use an empty list when nobody has one.
"hasUnlistedCondition" means a dietitian will look into something else about that person: keep their dishes plain and moderate.`;

export function buildModelRequest(req: PlanRequest, ingredients: Record<string, Ingredient>, cuisines: string[]) {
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
    ingredients: Object.values(ingredients).map((i) => ({
      id: i.id, name: i.name, allergens: i.allergens, groups: i.groups, fastingAllowed: i.upvasAllowed,
      per100g: { kcal: i.kcalPer100g, protein: i.proteinPer100g },
    })),
  };

  return { system: SYSTEM, payload, realId: new Map([...alias].map(([id, a]) => [a, id])), schema: outputSchema(Object.keys(ingredients)) };
}

const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (...values: string[]) => ({ type: "string", enum: values });

/** AC-MOD-05: the shape the model is held to. The 005 schemas parse it again afterwards. */
function outputSchema(ingredientIds: string[]) {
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

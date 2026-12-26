// Spec 030. The dietitian's tools. They run here, on data already in memory: no database, no network. Every argument comes from the
// model and is checked, and nothing a tool returns holds a name, an id of a person, or typed text.
import { calculateTargets } from "../../domain/targets";
import { MAX_GRAMS, maxPortion, validateMeal } from "../../domain/safety";
import { poorChoice } from "../../domain/suits";
import { computeNutrition } from "../../domain/nutrition";
import type { FastingType, Ingredient, RecipeLine } from "../../domain/types";
import { PORTION_MAX, PORTION_MIN, SLOT_SHARE } from "../generate-plan";
import { QUESTIONS } from "../questions";
import type { MealSlot, Person } from "../types";
import { outputSchema } from "./request";

export interface ToolContext {
  /** By alias, "person 1". */
  people: Map<string, Person>;
  ingredients: Record<string, Ingredient>;
  /** By alias: the answers already given. */
  answers: Map<string, Record<string, string>>;
}

const object = (properties: Record<string, unknown>, optional: string[] = []) =>
  ({ type: "object", properties, required: Object.keys(properties).filter((k) => !optional.includes(k)), additionalProperties: false });
const names = { type: "array", items: { type: "string" } };
// null too: the model sends it for "not fasting", and the provider refuses the whole reply when the schema does not allow it
const fasting = { type: ["string", "null"], enum: ["upvas_food", "fruits_milk", null] };
const slot = { type: "string", enum: ["breakfast", "lunch", "dinner", "snack"] };

export function toolDefinitions(ingredientIds: string[]) {
  const lines = { type: "array", items: object({ ingredientId: { type: "string", enum: ingredientIds }, grams: { type: "number" } }) };
  return [
    { name: "get_targets", description: "Daily calorie and nutrient targets for one person, and the most of each ingredient one serving may hold.", parameters: object({ person: { type: "string" } }) },
    { name: "find_ingredients", description: "The ingredients every one of these people may eat. Use only these.", parameters: object({ people: names, fasting }, ["fasting"]) },
    { name: "check_dish", description: "Check a dish for the people who would eat it: broken rules, and each person's portion and calories.", parameters: object({ people: names, slot, lines, fasting }, ["fasting"]) },
    { name: "ask_customer", description: "Ask one person one question from the fixed list, only when the answer would change their food.", parameters: object({ person: { type: "string" }, questionId: { type: "string", enum: QUESTIONS.map((q) => q.id) } }) },
    { name: "submit_plan", description: "Give the finished dishes. This ends your work.", parameters: outputSchema(ingredientIds) },
  ];
}

type Args = Record<string, unknown>;

function eaters(ctx: ToolContext, list: unknown, fast: unknown): Person[] | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  const found = list.map((a) => ctx.people.get(String(a)));
  if (found.some((p) => !p)) return null;
  const f = fast === "upvas_food" || fast === "fruits_milk" ? (fast as FastingType) : undefined;
  return (found as Person[]).map((p) => (f ? { ...p, fastingToday: f } : p));
}

const isLine = (l: unknown): l is RecipeLine => !!l && typeof (l as RecipeLine).ingredientId === "string" && Number.isFinite((l as RecipeLine).grams) && (l as RecipeLine).grams > 0;

/** `ask_customer` and `submit_plan` change what happens next, so the engine handles them itself. */
export function runTool(ctx: ToolContext, name: string, raw: unknown): unknown {
  const a = (raw && typeof raw === "object" ? raw : {}) as Args;
  if (name === "get_targets") {
    const p = ctx.people.get(String(a.person));
    if (!p) return { error: "no such person" };
    const t = calculateTargets(p);
    return {
      kcalPerDay: Math.round(t.kcal), proteinG: Math.round(t.proteinG), carbsG: Math.round(t.carbsG), fatG: Math.round(t.fatG),
      shareOfDayPerMeal: SLOT_SHARE, mostGramsPerServing: MAX_GRAMS,
    };
  }
  if (name === "find_ingredients") {
    const group = eaters(ctx, a.people, a.fasting);
    if (!group) return { error: "no such person" };
    return {
      ingredients: Object.values(ctx.ingredients)
        .filter((i) => validateMeal({ lines: [{ ingredientId: i.id, grams: 1 }], eaters: group, ingredients: ctx.ingredients }).ok)
        .map((i) => ({ id: i.id, name: i.name, kcal: i.kcalPer100g, protein: i.proteinPer100g, carbs: i.carbsPer100g, fat: i.fatPer100g })),
    };
  }
  if (name === "check_dish") {
    const group = eaters(ctx, a.people, a.fasting);
    const lines = Array.isArray(a.lines) ? a.lines : [];
    const mealSlot = String(a.slot) as MealSlot;
    if (!group || lines.length === 0 || !lines.every(isLine) || !(mealSlot in SLOT_SHARE)) return { error: "give known people, a slot and lines" };
    const alias = new Map([...ctx.people].map(([al, p]) => [p.id, al]));
    // the rule and the ingredient only: a violation's own words can quote what the customer typed
    const problems = validateMeal({ lines, eaters: group, ingredients: ctx.ingredients }).violations.map((v) => ({ person: alias.get(v.personId), rule: v.rule, ingredientId: v.ingredientId }));
    if (lines.some((l) => !ctx.ingredients[l.ingredientId])) return { ok: false, problems };
    const kcal = computeNutrition(lines, ctx.ingredients, 1).kcal;
    const perPerson = group.map((p) => {
      const target = calculateTargets(p).kcal * SLOT_SHARE[mealSlot];
      const portion = Math.min(kcal > 0 ? Math.min(PORTION_MAX, Math.max(PORTION_MIN, target / kcal)) : PORTION_MAX, maxPortion(lines));
      const n = computeNutrition(lines, ctx.ingredients, portion);
      return { person: alias.get(p.id), portion: Math.round(portion * 100) / 100, kcal: Math.round(n.kcal), proteinG: Math.round(n.proteinG), targetKcal: Math.round(target) };
    });
    // allowed, but not a first choice for someone's health: ingredient ids or "protein", never the condition (AC-DIE-10)
    const notBest = [...new Set(group.flatMap((p) => poorChoice(p, lines, ctx.ingredients)))];
    return { ok: problems.length === 0, problems, perPerson, ...(notBest.length ? { poorChoice: notBest } : {}) };
  }
  return { error: "no such tool" };
}

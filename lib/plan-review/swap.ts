import { fastCovers } from "../domain/safety";
import type { AiEngine } from "../ai/engine";
import { PORTION_MAX, PORTION_MIN, SLOT_SHARE } from "../ai/generate-plan";
import { parsePlanOutput, type EngineMeal } from "../ai/schemas";
import type { MealSlot, ValidationLogEntry } from "../ai/types";
import { computeNutrition } from "../domain/nutrition";
import { maxPortion, validateMeal } from "../domain/safety";
import { calculateTargets } from "../domain/targets";
import type { Ingredient, Person } from "../domain/types";
import { canConfirm, isApproved, isOutdated } from "./confirm";
import { indiaToday, isBeforeCutoff, mealDate } from "./cutoff";
import { findMeal } from "./plan";
import type { PlanMeal, ReviewPlan, SwapRecord } from "./types";

export const MAX_OPTIONS = 3;
/** AC-PLN-08: an option may not move anyone more than this far from the slot's calorie share. */
export const KCAL_DRIFT = 0.2;
const MAX_ASKS = 6;
const ENGINE_TIMEOUT_MS = 15_000;

export type SwapError =
  | "plan_closed"
  | "waiting_for_review"
  | "confirm_first"
  | "plan_outdated"
  | "cannot_confirm"
  | "plan_started"
  | "no_such_meal"
  | "meal_skipped"
  | "after_cutoff"
  | "too_late_to_swap"
  | "no_consent"
  | "search_failed";

export interface SwapContext {
  engine: AiEngine;
  ingredients: Record<string, Ingredient>;
  now: Date;
  /** Everyone who eats the meal must have consent on record (spec 004); a swap uses their health data. */
  hasConsent: (personId: string) => boolean;
  onBlocked?: (e: Omit<ValidationLogEntry, "planId" | "outcome">) => void;
  max?: number;
}

export interface SwapOption {
  meal: PlanMeal;
}

/** Why a plan with our team cannot be changed yet. An approved plan keeps its status until the customer confirms it, if they can. */
function whyWaiting(plan: ReviewPlan, now: Date, hasConsent: (personId: string) => boolean): SwapError {
  if (isOutdated(plan, now)) return "plan_outdated";
  if (!isApproved(plan)) return "waiting_for_review";
  if (canConfirm(plan, hasConsent, now).ok) return "confirm_first";
  const eating = plan.meals.filter((m) => !m.skip).flatMap((m) => m.personIds);
  return eating.some((id) => !hasConsent(id)) ? "no_consent" : "cannot_confirm";
}

type Gate = { ok: true; meal: PlanMeal } | { ok: false; error: SwapError };

/** Nothing sets a plan to in_progress, so a confirmed week counts as started from its first day, as in the database (0112). */
export const medicalWeekStarted = (plan: ReviewPlan, now: Date) =>
  !!plan.medicalFlag && (plan.status === "in_progress" || plan.status === "completed" || (plan.status === "confirmed" && plan.startDate <= indiaToday(now)));

/** AC-PLN-51: a dish can be swapped until the cook's visit starts. Without that time, the 6 pm cut-off is used, which is always earlier. */
export const swapOpen = (plan: ReviewPlan, meal: PlanMeal, now: Date): boolean =>
  meal.swapClosesAt === undefined ? isBeforeCutoff(mealDate(plan.startDate, meal.day), now) : meal.swapClosesAt !== null && now.getTime() < Date.parse(meal.swapClosesAt);

/** The same refusals as `mymeal.choose_swap` and `mymeal.set_portion`, so the screen and the database agree. */
function gate(what: "swap" | "portion", plan: ReviewPlan, key: string, now: Date, hasConsent: (personId: string) => boolean): Gate {
  if (plan.status === "rejected") return { ok: false, error: "plan_closed" };
  if (plan.status === "pending_dietitian_review") return { ok: false, error: whyWaiting(plan, now, hasConsent) };
  // a running plan that needed a dietitian is changed through support, not by the customer
  if (medicalWeekStarted(plan, now)) return { ok: false, error: "plan_started" };
  const meal = findMeal(plan, key);
  if (!meal) return { ok: false, error: "no_such_meal" };
  if (meal.skip) return { ok: false, error: "meal_skipped" };
  if (what === "swap" && !swapOpen(plan, meal, now)) return { ok: false, error: "too_late_to_swap" };
  if (what === "portion" && !isBeforeCutoff(mealDate(plan.startDate, meal.day), now)) return { ok: false, error: "after_cutoff" };
  if (meal.personIds.length === 0 || meal.personIds.some((id) => !hasConsent(id))) return { ok: false, error: "no_consent" };
  return { ok: true, meal };
}

const startedOrConfirmed = (plan: ReviewPlan) => plan.status === "confirmed" || plan.status === "in_progress";

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The people who eat this meal, as the safety core sees them today (current allergies, plus that day's fast). */
function eatersOf(plan: ReviewPlan, meal: PlanMeal): Person[] {
  return plan.people
    .filter((p) => meal.personIds.includes(p.id))
    .map((p) => {
      const f = plan.fasting.find((x) => x.memberId === p.id && x.day === meal.day && fastCovers(x, meal.slot))?.type;
      return f ? { ...p, fastingToday: f } : p;
    });
}

const clamp = (f: number) => Math.min(PORTION_MAX, Math.max(PORTION_MIN, f));

function withTimeout<T>(run: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("engine timed out")), ms);
  });
  return Promise.race([Promise.resolve().then(run), timeout]).finally(() => clearTimeout(timer));
}

function targetKcalFor(person: Person, slot: MealSlot): number {
  return calculateTargets(person).kcal * SLOT_SHARE[slot];
}

/** Builds a stored meal from a checked engine meal, with portions from each person's own target. */
function build(em: EngineMeal, personIds: string[], plan: ReviewPlan, db: Record<string, Ingredient>, versions: { engineVersion: string; promptVersion: string }): { meal: PlanMeal; drifted: boolean } {
  const dishKcal = computeNutrition(em.lines, db, 1).kcal;
  const portions: Record<string, number> = {};
  const nutritionPerPerson: PlanMeal["nutritionPerPerson"] = {};
  let drifted = false;
  for (const id of personIds) {
    const person = plan.people.find((p) => p.id === id)!;
    const target = targetKcalFor(person, em.slot);
    const f = Math.min(dishKcal > 0 ? clamp(target / dishKcal) : PORTION_MAX, maxPortion(em.lines));
    portions[id] = f;
    nutritionPerPerson[id] = computeNutrition(em.lines, db, f);
    if (Math.abs(nutritionPerPerson[id].kcal - target) / target > KCAL_DRIFT) drifted = true;
  }
  const total = Object.values(portions).reduce((a, b) => a + b, 0);
  return {
    drifted,
    meal: {
      day: em.day,
      slot: em.slot,
      personIds,
      name: em.name,
      method: em.method,
      oilLevel: em.oilLevel,
      spice: em.spice,
      prepMinutes: em.prepMinutes,
      packed: em.packed,
      lines: em.lines,
      portions,
      totalLines: em.lines.map((l) => ({ ingredientId: l.ingredientId, grams: l.grams * total })),
      nutritionPerPerson,
      engineVersion: versions.engineVersion,
      promptVersion: versions.promptVersion,
      checked: true,
    },
  };
}

/**
 * AC-PLN-07..09. Asks the engine for other dishes for this one slot and keeps only those that pass the safety core for
 * every person who eats the meal, whose recomputed calories are near the slot's share, and that are not already in
 * the plan. The engine is never trusted: its nutrition figures are ignored and its output is parsed first.
 */
export async function swapOptions(plan: ReviewPlan, key: string, ctx: SwapContext): Promise<{ ok: true; options: SwapOption[] } | { ok: false; error: SwapError }> {
  const g = gate("swap", plan, key, ctx.now, ctx.hasConsent);
  if (!g.ok) return g;
  const meal = g.meal;
  const max = ctx.max ?? MAX_OPTIONS;
  const eaters = eatersOf(plan, meal);
  const avoid = new Set(plan.meals.filter((m) => m.personIds.some((id) => meal.personIds.includes(id))).map((m) => m.name));
  const sameDayIngredients = plan.meals.filter((m) => m !== meal && m.day === meal.day && m.personIds.some((id) => meal.personIds.includes(id))).flatMap((m) => m.lines.map((l) => l.ingredientId));
  const options: SwapOption[] = [];
  let failed = false;

  for (let ask = 0; ask < MAX_ASKS && options.length < max; ask++) {
    let raw: unknown;
    try {
      raw = await withTimeout(
        () =>
          ctx.engine.generatePlan({
            householdId: plan.householdId,
            startDate: plan.startDate,
            defaults: plan.defaults,
            slots: [{ day: meal.day, slot: meal.slot, eaters, packed: meal.packed, avoidDishNames: [...avoid], preferHighProtein: false, sameDayIngredients }],
          }),
        ENGINE_TIMEOUT_MS,
      );
    } catch {
      failed = true;
      break;
    }
    const parsed = parsePlanOutput(raw);
    if (!parsed.ok) {
      failed = true;
      break;
    }
    const em = parsed.plan.meals.find((m) => m.day === meal.day && m.slot === meal.slot && sameSet(m.personIds, meal.personIds));
    if (!em) break;
    if (avoid.has(em.name)) break; // an engine that ignores "avoid" would loop on the same dish
    avoid.add(em.name);

    const log = (e: Omit<ValidationLogEntry, "planId" | "outcome" | "day" | "slot">) => ctx.onBlocked?.({ day: meal.day, slot: meal.slot, ...e });
    const unknown = em.lines.filter((l) => !ctx.ingredients[l.ingredientId]);
    if (unknown.length > 0) {
      for (const p of eaters) log({ rule: "UNKNOWN_INGREDIENT", personId: p.id, ingredientId: unknown[0].ingredientId, detail: "Ingredient is not in the verified database" });
      continue;
    }
    const result = validateMeal({ lines: em.lines, eaters, ingredients: ctx.ingredients });
    if (!result.ok) {
      for (const v of result.violations) log({ rule: v.rule, personId: v.personId, ingredientId: v.ingredientId, detail: v.detail });
      continue;
    }
    const built = build(em, meal.personIds, plan, ctx.ingredients, parsed.plan);
    if (built.drifted) continue;
    options.push({ meal: built.meal });
  }
  return failed && options.length === 0 ? { ok: false, error: "search_failed" } : { ok: true, options };
}

/**
 * Replaces one meal with a chosen option. Pure: returns the new plan and the evidence row, and changes nothing else.
 * The option may be minutes old, so everything is checked again against the plan as it is now: the same gate as when options
 * were offered, then the safety core for today's eaters. A skipped, paused, late or no longer safe meal is never quietly replaced.
 */
export function applySwap(
  plan: ReviewPlan,
  key: string,
  option: SwapOption,
  by: { actorId: string; now: Date; ingredients: Record<string, Ingredient>; hasConsent: (personId: string) => boolean },
): { ok: true; plan: ReviewPlan; record: SwapRecord } | { ok: false; error: SwapError | "option_mismatch" | "unsafe_option" } {
  const g = gate("swap", plan, key, by.now, by.hasConsent);
  if (!g.ok) return g;
  const old = g.meal;
  const o = option.meal;
  if (o.day !== old.day || o.slot !== old.slot || !sameSet(o.personIds, old.personIds)) return { ok: false, error: "option_mismatch" };
  if (o.lines.some((l) => !by.ingredients[l.ingredientId])) return { ok: false, error: "unsafe_option" };
  if (!validateMeal({ lines: o.lines, eaters: eatersOf(plan, old), ingredients: by.ingredients }).ok) return { ok: false, error: "unsafe_option" };
  const replacement: PlanMeal = { ...o, checked: true, checkedAt: by.now.toISOString(), changedAfterConfirm: startedOrConfirmed(plan) ? true : undefined };
  return {
    ok: true,
    plan: afterChange({ ...plan, meals: plan.meals.map((m) => (m === old ? replacement : m)) }, by.now),
    record: record("swap", plan, old, replacement.name, replacement, by),
  };
}

export type PortionSize = "smaller" | "normal" | "larger";
const SIZE_FACTOR: Record<PortionSize, number> = { smaller: 0.8, normal: 1, larger: 1.2 };

/** AC-PLN-13: the same dish, a different amount for one person. Ingredients never change, so no safety rule can break. */
export function changePortion(
  plan: ReviewPlan,
  key: string,
  personId: string,
  size: PortionSize,
  ctx: { actorId: string; now: Date; ingredients: Record<string, Ingredient>; hasConsent: (personId: string) => boolean },
): { ok: true; plan: ReviewPlan; record: SwapRecord } | { ok: false; error: SwapError | "not_an_eater" } {
  const g = gate("portion", plan, key, ctx.now, ctx.hasConsent);
  if (!g.ok) return g;
  const meal = g.meal;
  const person = plan.people.find((p) => p.id === personId);
  if (!person || !meal.personIds.includes(personId)) return { ok: false, error: "not_an_eater" };
  const dishKcal = computeNutrition(meal.lines, ctx.ingredients, 1).kcal;
  const base = dishKcal > 0 ? targetKcalFor(person, meal.slot) / dishKcal : PORTION_MAX;
  const portions = { ...meal.portions, [personId]: Math.min(clamp(base * SIZE_FACTOR[size]), maxPortion(meal.lines)) };
  const total = Object.values(portions).reduce((a, b) => a + b, 0);
  const changed: PlanMeal = {
    ...meal,
    portions,
    totalLines: meal.lines.map((l) => ({ ingredientId: l.ingredientId, grams: l.grams * total })),
    nutritionPerPerson: { ...meal.nutritionPerPerson, [personId]: computeNutrition(meal.lines, ctx.ingredients, portions[personId]) },
    changedAfterConfirm: startedOrConfirmed(plan) ? true : meal.changedAfterConfirm,
  };
  return {
    ok: true,
    plan: afterChange({ ...plan, meals: plan.meals.map((m) => (m === meal ? changed : m)) }, ctx.now),
    record: record("portion", plan, meal, meal.name, changed, ctx),
  };
}

/** Any change that adds or alters food makes an earlier approval stale, so a flagged plan goes back to review (AC-PLN-23). */
function afterChange(plan: ReviewPlan, now: Date): ReviewPlan {
  return { ...plan, lastChangeAt: now.toISOString(), status: plan.medicalFlag && plan.status !== "rejected" ? "pending_dietitian_review" : plan.status };
}

function record(kind: SwapRecord["kind"], plan: ReviewPlan, old: PlanMeal, newName: string, now: PlanMeal, by: { actorId: string; now: Date }): SwapRecord {
  return {
    kind,
    planId: plan.id,
    day: old.day,
    slot: old.slot,
    personIds: old.personIds,
    oldName: old.name,
    newName,
    actorId: by.actorId,
    at: by.now.toISOString(),
    engineVersion: now.engineVersion,
    promptVersion: now.promptVersion,
  };
}

import { requiresDietitianReview, validateMeal, fastCovers } from "../domain/safety";
import type { Ingredient } from "../domain/types";
import { mealDate } from "./cutoff";
import { mealKey } from "./plan";
import type { PlanMeal, ReviewPlan } from "./types";

/** Spec 029: which meals a change to health answers has held, and which of them the safety rules still pass. Pure, no I/O. */

/** The same rule as the cook's view (`mymeal.cook_meals`): a flagged week, and the meal unchecked or checked before an eater changed. */
export function isHeld(plan: ReviewPlan, meal: PlanMeal): boolean {
  if (!plan.unsafeFlags.length || meal.served) return false;
  if (!meal.checked || !meal.checkedAt) return true;
  const checked = Date.parse(meal.checkedAt);
  return meal.personIds.some((id) => Date.parse(plan.healthChangedAt?.[id] ?? "") > checked);
}

export interface Refusal {
  key: string;
  date: string;
  slot: PlanMeal["slot"];
  rule: string;
  ingredientId?: string;
}

export function judgeHeld(plan: ReviewPlan, by: { ingredients: Record<string, Ingredient>; hasConsent: (personId: string) => boolean; today: string }): { release: string[]; refuse: Refusal[] } {
  const release: string[] = [];
  const refuse: Refusal[] = [];
  // a week waiting for a dietitian, or newly needing one, is for them to release (AC-RCK-04)
  if (plan.status !== "confirmed" && plan.status !== "in_progress") return { release, refuse };
  if (requiresDietitianReview(plan.people).reasons.some((r) => !plan.reasons.includes(r))) return { release, refuse };

  for (const meal of plan.meals) {
    const date = mealDate(plan.startDate, meal.day);
    if (date < by.today || meal.skip || !isHeld(plan, meal)) continue;
    const key = mealKey(meal);
    const no = (rule: string, ingredientId?: string) => refuse.push({ key, date, slot: meal.slot, rule, ingredientId });
    const eaters = plan.people
      .filter((p) => meal.personIds.includes(p.id))
      .map((p) => {
        const fast = plan.fasting.find((f) => f.memberId === p.id && f.day === meal.day && fastCovers(f, meal.slot))?.type;
        return fast ? { ...p, fastingToday: fast } : p;
      });
    if (!meal.personIds.length || eaters.length !== meal.personIds.length || meal.personIds.some((id) => !by.hasConsent(id))) {
      no("CONSENT");
      continue;
    }
    const unknown = meal.lines.find((l) => !by.ingredients[l.ingredientId]);
    if (unknown || !meal.lines.length) {
      no("UNKNOWN_INGREDIENT", unknown?.ingredientId);
      continue;
    }
    const result = validateMeal({ lines: meal.lines, eaters, ingredients: by.ingredients });
    if (result.ok) release.push(key);
    else no(result.violations[0].rule, result.violations[0].ingredientId);
  }
  return { release, refuse };
}

export interface RecheckDeps {
  ingredients: Record<string, Ingredient>;
  today: () => string;
  stamp: (householdId: string) => Promise<string>;
  /** Confirmed weeks that carry a safety flag. */
  flaggedPlans: (householdId: string) => Promise<string[]>;
  load: (planId: string) => Promise<{ plan: ReviewPlan; hasConsent: (id: string) => boolean; mealIds: Record<string, string> } | null>;
  /** Meals already served or skipped, which are left as they are. */
  closedMeals: (planId: string) => Promise<Set<string>>;
  release: (householdId: string, stamp: string, planId: string, mealIds: string[]) => Promise<"stale" | number>;
  log: (planId: string, rows: { mealId: string; outcome: "passed" | "blocked"; rule: string; ingredientId?: string; date: string; slot: string }[]) => Promise<void>;
}

/**
 * Checks a home's held meals again and releases the safe ones (AC-RCK-01..06). The stamp is read before the answers, so a change made
 * meanwhile refuses the release and the check runs once more. Any failure leaves meals held.
 */
export async function recheckHeld(householdId: string, deps: RecheckDeps): Promise<{ released: number; held: number }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const stamp = await deps.stamp(householdId);
    let released = 0;
    let held = 0;
    let stale = false;
    for (const planId of await deps.flaggedPlans(householdId)) {
      const loaded = await deps.load(planId);
      if (!loaded) continue;
      const { plan, hasConsent, mealIds } = loaded;
      const today = deps.today();
      const closed = await deps.closedMeals(planId);
      const found = judgeHeld(plan, { ingredients: deps.ingredients, hasConsent, today });
      const open = (key: string) => !!mealIds[key] && !closed.has(mealIds[key]);
      const pass = found.release.filter(open);
      const fail = found.refuse.filter((r) => open(r.key));
      held += plan.meals.filter((m) => !m.skip && mealDate(plan.startDate, m.day) >= today && isHeld(plan, m) && open(mealKey(m))).length;
      if (pass.length) {
        const n = await deps.release(householdId, stamp, planId, pass.map((k) => mealIds[k]));
        if (n === "stale") {
          stale = true;
          break;
        }
        released += n;
        held -= n;
      }
      const at = (key: string) => {
        const m = plan.meals.find((x) => mealKey(x) === key)!;
        return { date: mealDate(plan.startDate, m.day), slot: m.slot };
      };
      await deps.log(planId, [
        ...pass.map((k) => ({ mealId: mealIds[k], outcome: "passed" as const, rule: "RECHECK", ...at(k) })),
        ...fail.map((r) => ({ mealId: mealIds[r.key], outcome: "blocked" as const, rule: r.rule, ingredientId: r.ingredientId, date: r.date, slot: r.slot })),
      ]);
    }
    if (!stale) return { released, held };
  }
  return { released: 0, held: 0 };
}

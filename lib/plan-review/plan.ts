import { checkInputs } from "../ai/inputs";
import { toPerson } from "../ai/inputs";
import type { HouseholdDraft, StoredPlan } from "../ai/types";
import { requiresDietitianReview } from "../domain/safety";
import type { PlanMeal, ReviewPlan } from "./types";

/** One meal's identity inside a plan: day, slot and who eats it. */
export function mealKey(m: { day: number; slot: string; personIds: string[] }): string {
  return `${m.day}:${m.slot}:${[...m.personIds].sort().join(",")}`;
}

export const findMeal = (plan: ReviewPlan, key: string): PlanMeal | undefined => plan.meals.find((m) => mealKey(m) === key);

/**
 * True when a meal's safety check cannot be relied on: it never passed, nobody eats it, someone eating it has no consent,
 * or someone's health data changed after it was checked (or we cannot tell when it was checked). Mirrors `mymeal.meal_check_stale`.
 */
export function mealIsStale(plan: ReviewPlan, meal: PlanMeal, hasConsent: (personId: string) => boolean): boolean {
  if (!meal.checked || meal.personIds.length === 0) return true;
  return meal.personIds.some((id) => {
    if (!hasConsent(id)) return true;
    const changed = plan.healthChangedAt?.[id];
    return changed !== undefined && (meal.checkedAt === undefined || changed > meal.checkedAt);
  });
}

/** Turns a plan from spec 005 into one that can be reviewed. Every meal in it already passed the safety core. */
export function fromStoredPlan(stored: StoredPlan, draft: HouseholdDraft): ReviewPlan {
  const people = checkInputs(draft).planned.map((m) => toPerson(m));
  const review = requiresDietitianReview(people);
  return {
    id: stored.id,
    householdId: stored.householdId,
    startDate: stored.startDate,
    status: stored.status,
    medicalFlag: review.required || stored.status === "pending_dietitian_review",
    reasons: stored.reviewReasons.length ? stored.reviewReasons : review.reasons,
    meals: stored.meals.map((m) => ({ ...m, checked: true })),
    people,
    fasting: draft.fasting ?? [],
    skippedMembers: stored.skipped,
    defaults: stored.defaults,
    reviews: [],
    lastChangeAt: null,
    confirmedAt: null,
    confirmedBy: null,
    unsafeFlags: [],
    engineVersion: stored.engineVersion,
    promptVersion: stored.promptVersion,
  };
}

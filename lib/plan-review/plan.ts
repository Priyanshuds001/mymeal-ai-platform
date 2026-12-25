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

/**
 * AC-PLN-04: "Safety checks passed" may only be shown when it is still true: no open flag, no allergy waiting to be matched,
 * and every meal that is still going to be cooked was checked after the latest change to the people who eat it.
 */
export function safetyShown(plan: ReviewPlan, hasConsent: (personId: string) => boolean): boolean {
  if (plan.status === "rejected" || plan.status === "pending_dietitian_review") return false;
  if (plan.unsafeFlags.length > 0 || plan.people.some((p) => (p.unmappedAllergies?.length ?? 0) > 0)) return false;
  return plan.meals.every((m) => m.skip !== undefined || !mealIsStale(plan, m, hasConsent));
}

/**
 * AC-PLN-48: a running week whose dishes were all checked, after which only body figures such as weight or goal changed. A change that can make a
 * dish unsafe puts an open flag on the week (migrations 0082, 0115), so without a flag there is nothing to check again.
 */
export function detailsChangedSince(plan: ReviewPlan, hasConsent: (personId: string) => boolean): boolean {
  if (safetyShown(plan, hasConsent) || (plan.status !== "confirmed" && plan.status !== "in_progress")) return false;
  return safetyShown({ ...plan, healthChangedAt: {} }, hasConsent);
}

import { mealIsStale } from "./plan";
import type { ConfirmRecord, Review, ReviewPlan } from "./types";

const isConfirmed = (plan: ReviewPlan) => plan.status === "confirmed" || plan.status === "in_progress" || plan.status === "completed";

export interface Confirmable {
  ok: boolean;
  reasons: string[];
}

const latestReview = (plan: ReviewPlan): Review | undefined => [...plan.reviews].sort((a, b) => a.at.localeCompare(b.at)).at(-1);

/**
 * AC-PLN-20..22. The database enforces the same rules; this is what the screen follows.
 * `hasConsent` answers for one person id (004's consent records).
 */
export function canConfirm(plan: ReviewPlan, hasConsent: (personId: string) => boolean): Confirmable {
  const reasons: string[] = [];
  if (isConfirmed(plan)) return { ok: false, reasons: ["already confirmed"] };
  if (plan.status === "rejected") reasons.push("this plan was rejected");

  const live = plan.meals.filter((m) => !m.skip);
  if (live.length === 0) reasons.push("there are no meals to confirm");
  if (live.some((m) => m.personIds.length === 0)) reasons.push("a meal has nobody assigned to eat it");
  if (live.some((m) => !m.checked)) reasons.push("a meal has not passed the safety checks");
  else if (live.some((m) => m.personIds.length > 0 && mealIsStale(plan, m, () => true))) reasons.push("health information changed after a meal was checked");
  if (plan.unsafeFlags.length > 0) reasons.push("a safety flag is still open");

  const eating = new Set(live.flatMap((m) => m.personIds));
  for (const p of plan.people) if (eating.has(p.id) && !hasConsent(p.id)) reasons.push(`${p.name} has not given consent to use health data`);

  if (plan.medicalFlag || plan.status === "pending_dietitian_review") {
    const r = latestReview(plan);
    if (!r) reasons.push("waiting for a check by our team");
    else if (r.decision !== "approved") reasons.push(`the check by our team is ${r.decision.replace("_", " ")}`);
    else if (plan.lastChangeAt && r.at < plan.lastChangeAt) reasons.push("the plan changed after it was approved, so it needs a new check");
  }
  return { ok: reasons.length === 0, reasons };
}

export type ConfirmResult =
  | { ok: true; plan: ReviewPlan; record: ConfirmRecord | null }
  | { ok: false; error: "cannot_confirm"; reasons: string[] };

/** AC-PLN-25: confirming a confirmed plan succeeds and writes nothing. */
export function confirmPlan(plan: ReviewPlan, by: string, now: Date, hasConsent: (personId: string) => boolean): ConfirmResult {
  if (isConfirmed(plan)) return { ok: true, plan, record: null };
  const c = canConfirm(plan, hasConsent);
  if (!c.ok) return { ok: false, error: "cannot_confirm", reasons: c.reasons };
  const at = now.toISOString();
  return { ok: true, plan: { ...plan, status: "confirmed", confirmedAt: at, confirmedBy: by }, record: { planId: plan.id, by, at } };
}

export type ReviewResult = { ok: true; plan: ReviewPlan } | { ok: false; error: "own_household" | "note_needed" | "plan_changed" };

/**
 * AC-PLN-28, 29. A rejected review closes the plan; changes requested leaves it waiting.
 * An approval must name the plan version the reviewer saw (`reviewedChangeAt` equal to the plan's `lastChangeAt`), so it
 * never covers content that changed after they opened it.
 */
export function recordReview(plan: ReviewPlan, review: Review, reviewerHouseholdId: string | null): ReviewResult {
  if (reviewerHouseholdId !== null && reviewerHouseholdId === plan.householdId) return { ok: false, error: "own_household" };
  if (review.decision !== "approved" && !review.notes?.trim()) return { ok: false, error: "note_needed" };
  if (review.decision === "approved" && (review.reviewedChangeAt ?? null) !== plan.lastChangeAt) return { ok: false, error: "plan_changed" };
  return {
    ok: true,
    plan: { ...plan, reviews: [...plan.reviews, review], status: review.decision === "rejected" ? "rejected" : plan.status },
  };
}

/** The sentence the customer sees about their plan (AC-PLN-22). Notes are the reviewer's own words. */
export function customerStatus(plan: ReviewPlan): string {
  if (plan.status === "confirmed") return "Confirmed";
  const r = latestReview(plan);
  if (r && r.decision === "rejected") return `Our team could not approve this plan: ${r.notes}`;
  if (r && r.decision === "changes_requested") return `Our team asked for changes: ${r.notes}`;
  if (plan.medicalFlag || plan.status === "pending_dietitian_review") {
    if (!r || (plan.lastChangeAt && r.at < plan.lastChangeAt)) return "Waiting for a check by our team";
    return "Checked by our team";
  }
  return "Ready to confirm";
}

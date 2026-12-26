import { describe, expect, it } from "vitest";
import { detailsChangedSince, safetyShown } from "./plan";
import type { ReviewPlan } from "./types";
import { canConfirm, confirmPlan, customerStatus, recordReview } from "./confirm";
import { EARLY, couple, makePlan } from "./fixtures";
import { household } from "../ai/fixtures";
import { member } from "../ai/fixtures";

const yes = () => true;
const NOW = new Date("2026-12-19T10:00:00Z");

describe("confirm week (AC-PLN-20..25)", () => {
  it("confirms a checked, validated plan when everyone has consent", async () => {
    const plan = await makePlan(couple());
    expect(canConfirm(plan, yes)).toEqual({ ok: true, reasons: [] });
    const r = confirmPlan(plan, "cust1", NOW, yes);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.status).toBe("confirmed");
    expect(r.plan.confirmedBy).toBe("cust1");
    expect(r.plan.confirmedAt).toBe(NOW.toISOString());
    expect(r.record).toBeTruthy();
  });
  it("is idempotent: the second press changes nothing and writes no second record", async () => {
    const plan = await makePlan(couple());
    const first = confirmPlan(plan, "cust1", NOW, yes);
    if (!first.ok) throw new Error("setup");
    const second = confirmPlan(first.plan, "cust1", new Date("2026-12-19T11:00:00Z"), yes);
    expect(second).toMatchObject({ ok: true, record: null });
    if (second.ok) expect(second.plan.confirmedAt).toBe(NOW.toISOString());
  });
  it("refuses while any meal has no passing check", async () => {
    const plan = await makePlan(couple());
    plan.meals[3] = { ...plan.meals[3], checked: false };
    expect(canConfirm(plan, yes).ok).toBe(false);
    expect(canConfirm(plan, yes).reasons).toContain("a meal has not passed the safety checks");
  });
  it("does not need a check on a skipped meal", async () => {
    const plan = await makePlan(couple());
    plan.meals[3] = { ...plan.meals[3], checked: false, skip: { reason: "skipped" } };
    expect(canConfirm(plan, yes).ok).toBe(true);
  });
  it("refuses when anyone in the plan has no consent, naming them", async () => {
    const plan = await makePlan(couple());
    const r = canConfirm(plan, (id) => id !== "rohan");
    expect(r.ok).toBe(false);
    expect(r.reasons.join(" ")).toContain("Rohan");
  });
  it("refuses a plan that is not waiting to be confirmed, a meal nobody eats, and a check made before a health change", async () => {
    const plan = await makePlan(couple());
    expect(canConfirm({ ...plan, status: "completed" }, yes).ok).toBe(false);
    expect(canConfirm({ ...plan, status: "in_progress" }, yes).ok).toBe(false);
    const nobody = { ...plan, meals: plan.meals.map((m, i) => (i === 3 ? { ...m, personIds: [] } : m)) };
    expect(canConfirm(nobody, yes).reasons).toContain("a meal has nobody assigned to eat it");
    const checked = { ...plan, meals: plan.meals.map((m) => ({ ...m, checkedAt: "2026-12-19T09:00:00.000Z" })) };
    expect(canConfirm({ ...checked, healthChangedAt: { asha: "2026-12-19T08:00:00.000Z" } }, yes).ok).toBe(true);
    const stale = canConfirm({ ...checked, healthChangedAt: { asha: "2026-12-19T09:30:00.000Z" } }, yes);
    expect(stale.ok).toBe(false);
    expect(stale.reasons).toContain("someone's health details changed after this plan was made, so please make a new one");
    expect(canConfirm({ ...plan, healthChangedAt: { asha: "2026-12-19T08:00:00.000Z" } }, yes).ok).toBe(false); // cannot tell when it was checked
  });
  it("refuses a plan with an open unsafe flag, a rejected plan and an empty plan", async () => {
    const plan = await makePlan(couple());
    expect(canConfirm({ ...plan, unsafeFlags: ["day 1 lunch"] }, yes).ok).toBe(false);
    expect(canConfirm({ ...plan, status: "rejected" }, yes).ok).toBe(false);
    expect(canConfirm({ ...plan, meals: [] }, yes).ok).toBe(false);
  });
});

describe("dietitian gate (AC-PLN-22, 23, 28, 29)", () => {
  const child = () => household({ members: [member(), member({ id: "aarav", name: "Aarav", isAccountHolder: false, ageYears: 9, goal: "maintain", sex: "male", heightCm: 130, weightKg: 28, targetWeightKg: 28 })] });
  it("a flagged plan waits for review", async () => {
    const plan = await makePlan(child());
    expect(plan.status).toBe("pending_dietitian_review");
    expect(plan.medicalFlag).toBe(true);
    const r = canConfirm(plan, yes);
    expect(r.ok).toBe(false);
    expect(customerStatus(plan)).toBe("Waiting for a check by our team");
  });
  it("an approval opens Confirm, and the approval goes stale after a later change", async () => {
    const plan = await makePlan(child());
    const approved = recordReview(plan, { reviewerId: "diet1", decision: "approved", at: "2026-12-19T09:00:00Z" }, "other-household");
    if (!approved.ok) throw new Error("setup");
    expect(canConfirm(approved.plan, yes).ok).toBe(true);
    const stale = { ...approved.plan, lastChangeAt: "2026-12-19T09:30:00Z" };
    expect(canConfirm(stale, yes).ok).toBe(false);
  });
  it("changes requested and rejected keep Confirm closed and say so, without the private note", async () => {
    const plan = await makePlan(child());
    const cr = recordReview(plan, { reviewerId: "d", decision: "changes_requested", notes: "Too little protein at dinner", at: "2026-12-19T09:00:00Z" }, "x");
    if (!cr.ok) throw new Error("setup");
    expect(canConfirm(cr.plan, yes).ok).toBe(false);
    expect(customerStatus(cr.plan)).toBe("Our team asked for changes to this plan. Please contact us");
    const rj = recordReview(plan, { reviewerId: "d", decision: "rejected", notes: "Not suitable", at: "2026-12-19T09:00:00Z" }, "x");
    if (!rj.ok) throw new Error("setup");
    expect(rj.plan.status).toBe("rejected");
    expect(customerStatus(rj.plan)).toBe("Our team could not approve this plan. Make a new plan or contact us");
    expect(canConfirm(rj.plan, yes).ok).toBe(false);
  });
  it("the latest review wins, so a later rejection beats an earlier approval", async () => {
    const plan = await makePlan(child());
    const a = recordReview(plan, { reviewerId: "d", decision: "approved", at: "2026-12-19T09:00:00Z" }, "x");
    if (!a.ok) throw new Error("setup");
    const b = recordReview(a.plan, { reviewerId: "d", decision: "changes_requested", notes: "Add protein", at: "2026-12-19T09:10:00Z" }, "x");
    if (!b.ok) throw new Error("setup");
    expect(canConfirm(b.plan, yes).ok).toBe(false);
  });
  it("an approval must name the plan version the reviewer saw (review: approval of unseen content)", async () => {
    const plan = { ...(await makePlan(child())), lastChangeAt: "2026-12-19T09:30:00.000Z" };
    const at = "2026-12-19T10:00:00.000Z";
    expect(recordReview(plan, { reviewerId: "d", decision: "approved", at }, "x")).toMatchObject({ ok: false, error: "plan_changed" });
    expect(recordReview(plan, { reviewerId: "d", decision: "approved", at, reviewedChangeAt: "2026-12-19T09:00:00.000Z" }, "x")).toMatchObject({ ok: false, error: "plan_changed" });
    expect(recordReview(plan, { reviewerId: "d", decision: "approved", at, reviewedChangeAt: plan.lastChangeAt }, "x").ok).toBe(true);
    expect(recordReview(plan, { reviewerId: "d", decision: "changes_requested", notes: "More protein", at }, "x").ok).toBe(true);
  });
  it("a reviewer cannot review their own household's plan", async () => {
    const plan = await makePlan(child());
    expect(recordReview(plan, { reviewerId: "d", decision: "approved", at: "2026-12-19T09:00:00Z" }, plan.householdId)).toMatchObject({ ok: false, error: "own_household" });
  });
  it("a note is needed for rejected and changes requested", async () => {
    const plan = await makePlan(child());
    expect(recordReview(plan, { reviewerId: "d", decision: "rejected", at: "2026-12-19T09:00:00Z" }, "x")).toMatchObject({ ok: false, error: "note_needed" });
  });
  it("confirming a flagged plan without an approval is refused", async () => {
    const plan = await makePlan(child());
    expect(confirmPlan(plan, "c", EARLY, yes)).toMatchObject({ ok: false });
  });
});

describe("AC-PLN-04 the safety line is shown only while it is true", () => {
  const plan = (more: Partial<ReviewPlan> = {}) => ({
    status: "confirmed", unsafeFlags: [], people: [{ id: "p" }], healthChangedAt: { p: "2026-12-20T10:00:00Z" },
    meals: [{ checked: true, checkedAt: "2026-12-21T10:00:00Z", personIds: ["p"] }], ...more,
  }) as unknown as ReviewPlan;
  it("shows it when every meal was checked after the last change", () => {
    expect(safetyShown(plan(), () => true)).toBe(true);
  });
  it("hides it after a later health change, an unmatched allergy, a flag or before the dietitian", () => {
    expect(safetyShown(plan({ healthChangedAt: { p: "2026-12-22T10:00:00Z" } }), () => true)).toBe(false);
    expect(safetyShown(plan({ people: [{ id: "p", unmappedAllergies: ["kiwi"] }] as unknown as ReviewPlan["people"] }), () => true)).toBe(false);
    expect(safetyShown(plan({ unsafeFlags: ["x"] }), () => true)).toBe(false);
    expect(safetyShown(plan({ status: "pending_dietitian_review" }), () => true)).toBe(false);
    expect(safetyShown(plan(), () => false)).toBe(false);
  });
  it("AC-PLN-48: says only details changed when a running week has no flag, and never hides a real problem", () => {
    const later = { healthChangedAt: { p: "2026-12-22T10:00:00Z" } };
    expect(detailsChangedSince(plan(later), () => true)).toBe(true);
    expect(detailsChangedSince(plan(), () => true)).toBe(false);
    expect(detailsChangedSince(plan({ ...later, unsafeFlags: ["x"] }), () => true)).toBe(false);
    expect(detailsChangedSince(plan({ ...later, status: "validated" }), () => true)).toBe(false);
    expect(detailsChangedSince(plan(later), () => false)).toBe(false);
    expect(detailsChangedSince(plan({ ...later, people: [{ id: "p", unmappedAllergies: ["kiwi"] }] as unknown as ReviewPlan["people"] }), () => true)).toBe(false);
  });
});

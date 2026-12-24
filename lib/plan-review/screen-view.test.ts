import { describe, expect, it } from "vitest";
import { EARLY, LATE, couple, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { skipMeal } from "./skip-pause";
import { buildWeekView, todaysMeals } from "./screen-view";

const yes = () => true;

describe("week view (AC-PLN-02, 14)", () => {
  it("lists every dish once per day with names, portions and a stable key", async () => {
    const plan = await makePlan(couple());
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    const dishes = v.days.flatMap((d) => d.meals);
    expect(dishes.length).toBe(plan.meals.length);
    const shared = dishes.find((m) => m.eaters.length === 2)!;
    expect(shared.eaters.map((e) => e.name).sort()).toEqual(["Asha", "Rohan"]);
    expect(shared.eaters.every((e) => e.portion > 0)).toBe(true);
    expect(new Set(dishes.map((m) => m.key)).size).toBe(dishes.length);
    expect(dishes.every((m) => plan.meals.some((p) => mealKey(p) === m.key))).toBe(true);
  });

  it("each day carries its India date", async () => {
    const plan = await makePlan(couple());
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.days[0].date).toBe(plan.startDate);
    expect(v.days[1].date > v.days[0].date).toBe(true);
  });

  it("allows changes before the cut-off", async () => {
    const plan = await makePlan(couple());
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    const first = v.days.find((d) => d.date === plan.startDate)!;
    expect(first.meals.every((m) => m.canChange && m.lockedReason === null)).toBe(true);
  });

  it("after the cut-off the controls are off and the screen says why (AC-PLN-14)", async () => {
    const plan = await makePlan(couple());
    const v = buildWeekView(plan, { now: LATE, hasConsent: yes });
    const first = v.days.find((d) => d.date === plan.startDate)!;
    for (const m of first.meals) {
      expect(m.canChange).toBe(false);
      expect(m.lockedReason).toMatch(/6 pm/);
    }
    const later = v.days.at(-1)!;
    expect(later.meals.every((m) => m.canChange)).toBe(true);
  });

  it("a skipped meal is shown as skipped and cannot be changed", async () => {
    let plan = await makePlan(couple());
    const key = mealKey(plan.meals[0]);
    const r = skipMeal(plan, key, EARLY);
    if (!r.ok) throw new Error("skip failed");
    plan = r.plan;
    const m = buildWeekView(plan, { now: EARLY, hasConsent: yes }).days.flatMap((d) => d.meals).find((x) => x.key === key)!;
    expect(m.skipped).toBe(true);
    expect(m.canChange).toBe(false);
    expect(m.canUndoSkip).toBe(true);
    const late = buildWeekView(plan, { now: LATE, hasConsent: yes }).days.flatMap((d) => d.meals).find((x) => x.key === key)!;
    expect(late.canUndoSkip).toBe(false);
  });

  it("nobody can change meals of a person without consent", async () => {
    const plan = await makePlan(couple());
    const v = buildWeekView(plan, { now: EARLY, hasConsent: (id) => id !== "rohan" });
    const withRohan = v.days.flatMap((d) => d.meals).filter((m) => m.eaters.some((e) => e.name === "Rohan"));
    expect(withRohan.length).toBeGreaterThan(0);
    expect(withRohan.every((m) => !m.canChange && m.lockedReason?.includes("consent"))).toBe(true);
  });
});

describe("confirm and status (AC-PLN-20, 22)", () => {
  it("a plan that needs no check can be confirmed", async () => {
    const plan = await makePlan(couple(), { medicalFlag: false });
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.confirm).toEqual({ enabled: true, reasons: [] });
    expect(v.status).toBe("Ready to confirm");
  });

  it("a flagged plan waits for the team and Confirm stays off", async () => {
    const plan = await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review" });
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.status).toBe("Waiting for a check by our team");
    expect(v.confirm.enabled).toBe(false);
    expect(v.confirm.reasons).toContain("waiting for a check by our team");
  });

  it("a rejection shows the reviewer's note", async () => {
    const plan = await makePlan(couple(), {
      medicalFlag: true,
      status: "rejected",
      reviews: [{ reviewerId: "r", decision: "rejected", notes: "Too little protein", at: "2026-12-19T09:00:00.000Z" }],
    });
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.status).toContain("Too little protein");
    expect(v.confirm.enabled).toBe(false);
  });

  it("a confirmed plan says so and offers no Confirm", async () => {
    const plan = await makePlan(couple(), { medicalFlag: false, status: "confirmed", confirmedAt: "2026-12-19T09:00:00.000Z", confirmedBy: "asha" });
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.status).toBe("Confirmed");
    expect(v.confirm.enabled).toBe(false);
    expect(v.confirmed).toBe(true);
  });

  it("a plan waiting for review cannot be changed meal by meal", async () => {
    const plan = await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review" });
    const meals = buildWeekView(plan, { now: EARLY, hasConsent: yes }).days.flatMap((d) => d.meals);
    expect(meals.every((m) => !m.canSwap)).toBe(true);
  });
});

describe("today's meals", () => {
  it("returns only the meals dated today in India, in slot order", async () => {
    const plan = await makePlan(couple());
    const today = todaysMeals(plan, { now: new Date("2026-12-21T04:00:00Z"), hasConsent: yes });
    expect(today.date).toBe("2026-12-21");
    expect(today.meals.length).toBeGreaterThan(0);
    const order = ["breakfast", "lunch", "snack", "dinner"];
    const idx = today.meals.map((m) => order.indexOf(m.slot));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });

  it("is empty when the plan does not cover today", async () => {
    const plan = await makePlan(couple());
    expect(todaysMeals(plan, { now: new Date("2030-01-01T04:00:00Z"), hasConsent: yes }).meals).toEqual([]);
  });
});

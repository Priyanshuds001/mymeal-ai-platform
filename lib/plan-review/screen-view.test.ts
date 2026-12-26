import { describe, expect, it } from "vitest";
import { mealDate } from "./cutoff";
import { EARLY, LATE, couple, engine, ingredients, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { skipMeal } from "./skip-pause";
import { buildWeekView, todaysMeals } from "./screen-view";
import { afterChange, changeNote } from "./told";
import { swapOptions } from "./swap";
import type { ReviewPlan } from "./types";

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

  it("AC-DIE-13 says who made the dishes, and never denies the AI's part in a mixed week", async () => {
    const plan = await makePlan(couple());
    const shown = (p: ReviewPlan) => buildWeekView(p, { now: EARLY, hasConsent: yes }).madeBy;
    const by = (ai: (i: number) => boolean) => shown({ ...plan, meals: plan.meals.map((m, i) => (ai(i) ? { ...m, engineVersion: "openai/gpt-oss-120b" } : m)) });
    expect(by(() => false)).toBe("Standard plan, not made by the AI dietitian.");
    expect(by((i) => i === 0)).toBe("Some dishes are from the AI dietitian. The rest are from our standard list.");
    expect(by((i) => i > 0)).toBe("Some dishes are from the AI dietitian. The rest are from our standard list.");
    expect(by(() => true)).toBeNull();
  });

  it("MYAI-064 says before and after a change that a checked week goes back to our team", async () => {
    const plan = { ...(await makePlan(couple())), medicalFlag: true, status: "confirmed" as const };
    expect(changeNote(plan, EARLY)).toMatch(/check the whole week again.*cook does not see it.*confirm it again/);
    expect(afterChange("Meal swapped.", changeNote(plan, EARLY))).toBe("Meal swapped. Our team now checks the week again. We will tell you when you can confirm it.");
    // nothing to say when no one checks it, when it cannot be changed, or while it is already waiting
    expect(changeNote({ ...plan, medicalFlag: false }, EARLY)).toBeNull();
    expect(changeNote(plan, new Date(`${plan.startDate}T06:00:00Z`))).toBeNull();
    for (const status of ["pending_dietitian_review", "rejected"] as const) expect(changeNote({ ...plan, status }, EARLY)).toBeNull();
    expect(afterChange("Meal swapped.", null)).toBe("Meal swapped.");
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

  it("a dish can be swapped until the cook's visit starts, when the rest has closed (AC-PLN-51)", async () => {
    const plan = await makePlan(couple());
    const at = (closes: string | null, over: Partial<ReviewPlan> = {}, now = new Date("2026-12-21T03:00:00Z")) =>
      buildWeekView({ ...plan, ...over, meals: plan.meals.map((m) => ({ ...m, swapClosesAt: closes })) }, { now, hasConsent: yes }).days[0].meals[0];
    const open = at("2026-12-21T05:30:00+00:00");
    expect(open).toMatchObject({ canSwap: true, canChange: true, canPortion: false, canSkip: false });
    expect(open.lockedReason).toMatch(/swap this dish until 11:00 am/i);
    for (const shut of [at("2026-12-21T03:00:00+00:00"), at(null)]) {
      expect(shut).toMatchObject({ canSwap: false, canChange: false, lockedReason: "It is too late to change this meal." });
    }
    // a plan with our team, or a medical week that has begun, is still not changed by the customer
    expect(at("2026-12-21T05:30:00+00:00", { status: "pending_dietitian_review" }).canChange).toBe(false);
    expect(at("2026-12-21T05:30:00+00:00", { status: "confirmed", medicalFlag: true }).canChange).toBe(false);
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

  it("a plan that health changes made unusable asks for a new one, approved or not", async () => {
    const base = await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review" });
    const healthChangedAt = Object.fromEntries(base.people.map((p) => [p.id, "2099-01-01T00:00:00.000Z"]));
    const see = (over: object) => buildWeekView({ ...base, ...over }, { now: EARLY, hasConsent: yes });
    expect(see({})).toMatchObject({ outdated: false, status: "Waiting for a check by our team" });
    expect(see({ healthChangedAt })).toMatchObject({ outdated: true, status: "Needs a new plan" });
    expect(see({ healthChangedAt, reviews: [{ decision: "approved", at: "2026-12-19T09:00:00.000Z" }] })).toMatchObject({ outdated: true, status: "Needs a new plan" });
    // a week already running is checked again meal by meal (spec 029), never replaced
    expect(see({ healthChangedAt, status: "confirmed" })).toMatchObject({ outdated: false, status: "Confirmed" });
    expect(see({ healthChangedAt, status: "in_progress" }).outdated).toBe(false);
  });

  it("a paused week waits for our team when only days gone by have an old check, and needs a new plan when coming meals do", async () => {
    const base = await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review", heldFrom: "in_progress", confirmedAt: "2026-12-19T00:00:00.000Z" });
    const day2 = new Date(`${mealDate(base.startDate, 2)}T06:00:00Z`);
    // an allergy changed on the 2nd; the meals from day `from` on were checked again after it
    const week = (from: number, over: object = {}): ReviewPlan => ({
      ...base, ...over,
      healthChangedAt: Object.fromEntries(base.people.map((p) => [p.id, "2026-01-02T00:00:00.000Z"])),
      meals: base.meals.map((m) => ({ ...m, checkedAt: m.day < from ? "2026-01-01T00:00:00.000Z" : "2026-01-03T00:00:00.000Z" })),
    });
    const see = (plan: ReviewPlan) => buildWeekView(plan, { now: day2, hasConsent: yes });
    const waiting = see(week(2));
    expect(waiting).toMatchObject({ outdated: false, status: "Waiting for a check by our team" });
    expect(waiting.confirm.reasons).toEqual(["waiting for a check by our team"]);
    expect(see(week(3))).toMatchObject({ outdated: true, status: "Needs a new plan" });   // today's meals count
    // a week nobody paused is confirmed as a whole, so every meal counts (confirm_plan)
    expect(see(week(2, { heldFrom: null }))).toMatchObject({ outdated: true });
    // the meal page gives the same reason
    const key = mealKey(base.meals.find((m) => m.day === 3)!);
    const page = async (plan: ReviewPlan) => swapOptions(plan, key, { engine: engine(), ingredients, now: day2, hasConsent: yes });
    expect(await page(week(2))).toMatchObject({ error: "waiting_for_review" });
    expect(await page(week(3))).toMatchObject({ error: "plan_outdated" });
  });

  it("a rejection says so and keeps the reviewer's note private", async () => {
    const plan = await makePlan(couple(), {
      medicalFlag: true,
      status: "rejected",
      reviews: [{ reviewerId: "r", decision: "rejected", notes: "Too little protein", at: "2026-12-19T09:00:00.000Z" }],
    });
    const v = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(v.status).toContain("could not approve this plan");
    expect(JSON.stringify(v)).not.toContain("Too little protein");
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
    expect(meals.every((m) => !m.canSwap && !m.canPortion && !m.canChange)).toBe(true);   // MYAI-072: portions are refused too
  });
});

describe("MYAI-068 a dish on hold", () => {
  it("is marked, unless it was already served", async () => {
    const base = await makePlan(couple(), { status: "confirmed" });
    const plan = { ...base, unsafeFlags: [{} as never], healthChangedAt: Object.fromEntries(base.people.map((p) => [p.id, "2099-01-01T00:00:00.000Z"])), meals: base.meals.map((m, i) => (i === 0 ? { ...m, served: true } : m)) };
    const cards = buildWeekView(plan, { now: EARLY, hasConsent: yes }).days.flatMap((d) => d.meals);
    expect(cards.find((m) => m.key === mealKey(plan.meals[0]))!.held).toBe(false);
    expect(cards.filter((m) => m.held)).toHaveLength(cards.length - 1);
  });
});

describe("MYAI-072 a medical week that has begun", () => {
  it("offers no swap or portion button, and says who can change it", async () => {
    const plan = await makePlan(couple(), { medicalFlag: true, status: "confirmed" });
    const day0 = new Date(`${plan.startDate}T06:00:00Z`);
    const last = buildWeekView(plan, { now: day0, hasConsent: yes }).days.at(-1)!.meals;
    expect(last.every((m) => !m.canChange && !m.canPortion && m.canSkip)).toBe(true);
    expect(last[0].lockedReason).toBe("This plan has started. Please contact support to change it.");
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

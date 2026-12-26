import { describe, expect, it } from "vitest";
import { household } from "../ai/fixtures";
import { calculateTargets } from "../domain/targets";
import { couple, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { skipMeal } from "./skip-pause";
import { dayTotals, personTab, together } from "./views";
import { EARLY } from "./fixtures";

describe("person tabs and Together (AC-PLN-02, 05, 06)", () => {
  it("a person's tab shows only their meals and portions", async () => {
    const plan = await makePlan(couple());
    const tab = personTab(plan, "rohan");
    expect(tab.length).toBeGreaterThan(0);
    for (const e of tab) {
      expect(e.portion).toBeGreaterThan(0);
      expect(plan.meals.find((m) => m.day === e.day && m.slot === e.slot && m.personIds.includes("rohan"))?.name).toBe(e.name);
    }
    expect(tab.every((e) => e.day >= 0)).toBe(true);
  });
  it("Together shows a shared dish once with each person's portion", async () => {
    const plan = await makePlan(couple());
    const t = together(plan);
    const shared = t.flatMap((d) => d.meals).filter((m) => m.eaters.length === 2);
    expect(shared.length).toBeGreaterThan(0);
    for (const m of shared) expect(m.eaters.map((e) => e.personId).sort()).toEqual(["asha", "rohan"]);
    const count = t.flatMap((d) => d.meals).length;
    expect(count).toBe(plan.meals.length);
  });
  it("marks the dishes of a fasting person", async () => {
    const plan = await makePlan(couple({ fasting: [{ memberId: "asha", day: 0, type: "upvas_food" }] }));
    const day0 = together(plan).find((d) => d.day === 0)!;
    const withAsha = day0.meals.filter((m) => m.eaters.some((e) => e.personId === "asha"));
    expect(withAsha.length).toBeGreaterThan(0);
    expect(withAsha.every((m) => m.fasting)).toBe(true);
    expect(day0.meals.filter((m) => m.eaters.every((e) => e.personId !== "asha")).every((m) => !m.fasting)).toBe(true);
    const day1 = together(plan).find((d) => d.day === 1)!;
    expect(day1.meals.every((m) => !m.fasting)).toBe(true);
  });
  it("shows members left out of the plan with what they lack", async () => {
    const plan = await makePlan(household({ members: [...couple().members, { id: "kid", name: "Kid", isAccountHolder: false }] }));
    const t = together(plan);
    expect(plan.skippedMembers.map((s) => s.name)).toContain("Kid");
    expect(t.flatMap((d) => d.meals).every((m) => m.eaters.every((e) => e.personId !== "kid"))).toBe(true);
  });
});

describe("planned totals (AC-PLN-03)", () => {
  it("sums a person's day against their target and says Target met within 5%", async () => {
    const plan = await makePlan();
    const target = calculateTargets(plan.people[0]);
    const t = dayTotals(plan, "asha", 0, target);
    expect(t.plannedKcal).toBeGreaterThan(0);
    expect(t.targetKcal).toBeCloseTo(target.kcal, 6);
    expect(t.label).toBe("planned");
    expect(t.targetMet).toBe(!t.proteinShort && Math.abs(t.plannedKcal - t.targetKcal) / t.targetKcal <= 0.05);
  });
  it("judges protein against the meals the home asked for, not a whole day (AC-PLN-49)", async () => {
    const plan = await makePlan(household({ mealsWanted: ["lunch", "dinner"] }));
    const target = calculateTargets(plan.people[0]);
    const planned = dayTotals(plan, "asha", 0, target).plannedProteinG;
    const need = (share: number) => dayTotals(plan, "asha", 0, { ...target, proteinG: planned / share }).proteinShort;
    expect(need(0.6)).toBe(false); // exactly what lunch and dinner should carry
    expect(need(0.5)).toBe(true);
    const lunch = plan.meals.find((x) => x.day === 0 && x.slot === "lunch")!;
    const r = skipMeal(plan, mealKey(lunch), EARLY);
    if (!r.ok) throw new Error("setup");
    expect(dayTotals(r.plan, "asha", 0, { ...target, proteinG: planned / 0.6 }).proteinShort).toBe(true); // skipping is not "enough"
  });
  it("leaves skipped meals out and then is not met", async () => {
    const plan = await makePlan();
    const m = plan.meals.find((x) => x.day === 0 && x.slot === "lunch")!;
    const r = skipMeal(plan, mealKey(m), EARLY);
    if (!r.ok) throw new Error("setup");
    const target = calculateTargets(plan.people[0]);
    const before = dayTotals(plan, "asha", 0, target).plannedKcal;
    const after = dayTotals(r.plan, "asha", 0, target);
    expect(after.plannedKcal).toBeLessThan(before);
    expect(after.targetMet).toBe(false);
  });
});

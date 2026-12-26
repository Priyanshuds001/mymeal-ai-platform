import { describe, expect, it } from "vitest";
import { household, member } from "../ai/fixtures";
import { SLOT_SHARE } from "../ai/generate-plan";
import { addPeanut, wrapEngine } from "../ai/test-helpers";
import { computeNutrition } from "../domain/nutrition";
import { validateMeal } from "../domain/safety";
import { calculateTargets } from "../domain/targets";
import { EARLY, LATE, couple, engine, ingredients, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { applySwap, changePortion, swapOptions } from "./swap";

const yes = () => true;
const peanutHome = () => household({ members: [member({ allergies: [{ allergen: "peanut", severity: "severe" }] })] });

describe("swap options (AC-PLN-07..09)", () => {
  it("offers at most three, each new, safe for every eater, with nutrition recomputed from ingredients", async () => {
    const plan = await makePlan(couple());
    const meal = plan.meals.find((m) => m.slot === "lunch" && m.personIds.length === 2)!;
    const r = await swapOptions(plan, mealKey(meal), { engine: engine(), ingredients, now: EARLY, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    expect(r.options.length).toBeGreaterThan(0);
    expect(r.options.length).toBeLessThanOrEqual(3);
    const names = new Set(r.options.map((o) => o.meal.name));
    expect(names.size).toBe(r.options.length);
    expect(names.has(meal.name)).toBe(false);
    const eaters = plan.people.filter((p) => meal.personIds.includes(p.id));
    for (const o of r.options) {
      expect(validateMeal({ lines: o.meal.lines, eaters, ingredients }).ok).toBe(true);
      for (const id of meal.personIds) {
        const f = o.meal.portions[id];
        expect(o.meal.nutritionPerPerson[id].kcal).toBeCloseTo(computeNutrition(o.meal.lines, ingredients, f).kcal, 6);
        expect(o.meal.nutritionPerPerson[id].source).toBe("verified");
      }
      expect(o.meal.checked).toBe(true);
    }
  });
  it("never offers a dish that fails a rule: an unsafe engine answer is dropped and logged (AC-PLN-07, 09)", async () => {
    const plan = await makePlan(peanutHome());
    const meal = plan.meals[0];
    const bad = wrapEngine(engine(), (raw) => addPeanut(raw, () => true));
    const blocked: string[] = [];
    const r = await swapOptions(plan, mealKey(meal), { engine: bad, ingredients, now: EARLY, hasConsent: yes, onBlocked: (e) => blocked.push(e.rule) });
    expect(r).toMatchObject({ ok: true, options: [] });
    expect(blocked).toContain("SAF-01");
  });
  it("MYAI-075 says the search failed, not that nothing is safe, when the engine fails or returns junk", async () => {
    const plan = await makePlan();
    const key = mealKey(plan.meals[0]);
    const junk = wrapEngine(engine(), () => ({ nonsense: true }));
    expect(await swapOptions(plan, key, { engine: junk, ingredients, now: EARLY, hasConsent: yes })).toEqual({ ok: false, error: "search_failed" });
    const down = { ...engine(), generatePlan: async () => { throw new Error("down"); } } as never;
    expect(await swapOptions(plan, key, { engine: down, ingredients, now: EARLY, hasConsent: yes })).toEqual({ ok: false, error: "search_failed" });
  });
  it("drops an option that moves a person more than 20% from the slot's calorie share (AC-PLN-08)", async () => {
    const plan = await makePlan();
    const meal = plan.meals.find((m) => m.slot === "snack")!;
    const huge = wrapEngine(engine(), (raw) => ({
      ...raw,
      meals: raw.meals.map((m: any) => ({ ...m, lines: [{ ingredientId: "peanut", grams: 1 }] })),
    }));
    const r = await swapOptions(plan, mealKey(meal), { engine: huge, ingredients, now: EARLY, hasConsent: yes });
    expect(r).toMatchObject({ ok: true, options: [] });
  });
  it("is open until the cook's visit starts, while portions close at 6 pm (AC-PLN-51)", async () => {
    const base = await makePlan();
    const plan = { ...base, meals: base.meals.map((m) => ({ ...m, swapClosesAt: "2026-12-21T05:30:00+00:00" })) };
    const key = mealKey(plan.meals[0]);
    const ctx = { engine: engine(), ingredients, now: new Date("2026-12-21T05:29:00Z"), hasConsent: yes };
    const r = await swapOptions(plan, key, ctx);
    if (!r.ok || !r.options[0]) throw new Error("no options");
    expect(applySwap(plan, key, r.options[0], { ...ctx, actorId: "c" })).toMatchObject({ ok: true });
    expect(applySwap(plan, key, r.options[0], { ...ctx, actorId: "c", now: new Date("2026-12-21T05:30:00Z") })).toMatchObject({ ok: false, error: "too_late_to_swap" });
    expect(changePortion(plan, key, plan.meals[0].personIds[0], "larger", { ...ctx, actorId: "c" })).toMatchObject({ ok: false, error: "after_cutoff" });
  });
  it("refuses after the cut-off, while waiting for review, for a rejected plan, for a skipped meal and an unknown meal", async () => {
    const plan = await makePlan();
    const key = mealKey(plan.meals[0]);
    const ctx = { engine: engine(), ingredients, now: EARLY, hasConsent: yes };
    expect(await swapOptions(plan, key, { ...ctx, now: LATE })).toMatchObject({ ok: false, error: "too_late_to_swap" });
    expect(await swapOptions({ ...plan, status: "pending_dietitian_review" }, key, ctx)).toMatchObject({ ok: false, error: "waiting_for_review" });
    expect(await swapOptions({ ...plan, status: "rejected" }, key, ctx)).toMatchObject({ ok: false, error: "plan_closed" });
    expect(await swapOptions({ ...plan, meals: plan.meals.map((m, i) => (i === 0 ? { ...m, skip: { reason: "skipped" as const } } : m)) }, key, ctx)).toMatchObject({ ok: false, error: "meal_skipped" });
    expect(await swapOptions(plan, "9:lunch:nobody", ctx)).toMatchObject({ ok: false, error: "no_such_meal" });
  });
  it("applies the person's fasting rule to the options", async () => {
    const h = household({ fasting: [{ memberId: "asha", day: 0, type: "upvas_food" }] });
    const plan = await makePlan(h);
    const meal = plan.meals.find((m) => m.day === 0 && m.slot === "lunch")!;
    const r = await swapOptions(plan, mealKey(meal), { engine: engine(), ingredients, now: EARLY, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    for (const o of r.options) {
      const eaters = plan.people.map((p) => ({ ...p, fastingToday: "upvas_food" as const }));
      expect(validateMeal({ lines: o.meal.lines, eaters, ingredients }).ok).toBe(true);
    }
  });
});

describe("applying a swap (AC-PLN-10, 11, 23)", () => {
  async function firstOption(plan: Awaited<ReturnType<typeof makePlan>>, slot = "lunch") {
    const meal = plan.meals.find((m) => m.slot === slot)!;
    const r = await swapOptions(plan, mealKey(meal), { engine: engine(), ingredients, now: EARLY, hasConsent: yes });
    if (!r.ok || r.options.length === 0) throw new Error("no option");
    return { meal, option: r.options[0] };
  }
  it("replaces the meal, keeps the others, and returns one evidence record", async () => {
    const plan = await makePlan(couple());
    const { meal, option } = await firstOption(plan);
    const r = applySwap(plan, mealKey(meal), option, { actorId: "cust1", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.meals.length).toBe(plan.meals.length);
    expect(r.plan.meals.find((m) => m.day === meal.day && m.slot === meal.slot && m.personIds.join() === meal.personIds.join())?.name).toBe(option.meal.name);
    expect(r.plan.meals.filter((m) => m.name === meal.name).length).toBe(plan.meals.filter((m) => m.name === meal.name).length - 1);
    expect(r.record).toMatchObject({ kind: "swap", oldName: meal.name, newName: option.meal.name, actorId: "cust1", planId: plan.id, engineVersion: option.meal.engineVersion });
    expect(plan.meals.find((m) => m.name === meal.name)).toBeTruthy();
    expect(r.plan.lastChangeAt).toBe(EARLY.toISOString());
  });
  it("on a confirmed plan marks the meal changed for the cook", async () => {
    const plan = { ...(await makePlan(couple())), status: "confirmed" as const };
    const { meal, option } = await firstOption(plan);
    const r = applySwap(plan, mealKey(meal), option, { actorId: "cust1", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.status).toBe("confirmed");
    expect(r.plan.meals.filter((m) => m.changedAfterConfirm).length).toBe(1);
  });
  it("on a flagged plan sends it back for review and makes the approval stale", async () => {
    const child = household({ members: [member(), member({ id: "aarav", name: "Aarav", isAccountHolder: false, ageYears: 9, goal: "maintain", sex: "male", heightCm: 130, weightKg: 28, targetWeightKg: 28 })] });
    const base = await makePlan(child);
    const plan = { ...base, status: "confirmed" as const, reviews: [{ reviewerId: "d", decision: "approved" as const, at: "2026-12-19T09:00:00Z" }] };
    const { meal, option } = await firstOption(plan);
    const r = applySwap(plan, mealKey(meal), option, { actorId: "cust1", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.status).toBe("pending_dietitian_review");
    expect(new Date(r.plan.lastChangeAt!).getTime()).toBeGreaterThan(new Date(plan.reviews[0].at).getTime());
  });
  it("stamps the meal with the time it was checked", async () => {
    const plan = await makePlan(couple());
    const { meal, option } = await firstOption(plan);
    const r = applySwap(plan, mealKey(meal), option, { actorId: "c", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.meals.find((m) => m.name === option.meal.name)?.checkedAt).toBe(EARLY.toISOString());
  });
  it("checks again at the moment of choosing: a dish that is no longer safe is refused (review: stale option)", async () => {
    const plan = await makePlan(couple());
    const { meal, option } = await firstOption(plan);
    const withPeanut = { ...option, meal: { ...option.meal, lines: [{ ingredientId: "peanut", grams: 10 }] } };
    const allergic = { ...plan, people: plan.people.map((p) => (p.id === "asha" ? { ...p, allergies: [{ allergen: "peanut", severity: "severe" as const }] } : p)) };
    expect(applySwap(allergic, mealKey(meal), withPeanut, { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "unsafe_option" });
  });
  it("does not bring a skipped meal back, and refuses late, waiting-for-review and consentless choices", async () => {
    const plan = await makePlan(couple());
    const { meal, option } = await firstOption(plan);
    const key = mealKey(meal);
    const ctx = { actorId: "c", now: EARLY, ingredients, hasConsent: yes };
    const skipped = { ...plan, meals: plan.meals.map((m) => (mealKey(m) === key ? { ...m, skip: { reason: "paused" as const } } : m)) };
    expect(applySwap(skipped, key, option, ctx)).toMatchObject({ ok: false, error: "meal_skipped" });
    expect(applySwap(plan, key, option, { ...ctx, now: LATE })).toMatchObject({ ok: false, error: "too_late_to_swap" });
    expect(applySwap({ ...plan, status: "pending_dietitian_review" }, key, option, ctx)).toMatchObject({ ok: false, error: "waiting_for_review" });
    expect(applySwap(plan, key, option, { ...ctx, hasConsent: (id: string) => id !== "rohan" })).toMatchObject({ ok: false, error: "no_consent" });
  });
  it("refuses an option made for a different meal", async () => {
    const plan = await makePlan(couple());
    const { option } = await firstOption(plan);
    const other = plan.meals.find((m) => m.slot === "dinner")!;
    expect(applySwap(plan, mealKey(other), option, { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "option_mismatch" });
  });
  it("a plan that has started and needs a dietitian is not changed by the customer (review: running medical plan)", async () => {
    const plan = await makePlan(couple());
    const { meal, option } = await firstOption(plan);
    const running = { ...plan, medicalFlag: true, status: "in_progress" as const };
    expect(applySwap(running, mealKey(meal), option, { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "plan_started" });
    expect(changePortion(running, mealKey(meal), "asha", "larger", { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "plan_started" });
    // MYAI-004: a confirmed week has started once its first day arrives; the status itself never changes
    const last = plan.meals.reduce((a, b) => (b.day > a.day ? b : a));
    const firstDay = new Date(`${plan.startDate}T06:00:00Z`);
    const confirmed = { ...plan, medicalFlag: true, status: "confirmed" as const };
    expect(changePortion(confirmed, mealKey(last), last.personIds[0], "larger", { actorId: "c", now: firstDay, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "plan_started" });
    expect(changePortion({ ...confirmed, medicalFlag: false }, mealKey(last), last.personIds[0], "larger", { actorId: "c", now: firstDay, ingredients, hasConsent: yes })).toMatchObject({ ok: true });
    expect(changePortion(confirmed, mealKey(last), last.personIds[0], "larger", { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: true });
  });
  it("without consent, no options are offered and no portion changes (review: consent)", async () => {
    const plan = await makePlan(couple());
    const meal = plan.meals.find((m) => m.personIds.includes("rohan"))!;
    const no = (id: string) => id !== "rohan";
    expect(await swapOptions(plan, mealKey(meal), { engine: engine(), ingredients, now: EARLY, hasConsent: no })).toMatchObject({ ok: false, error: "no_consent" });
    expect(changePortion(plan, mealKey(meal), "asha", "larger", { actorId: "c", now: EARLY, ingredients, hasConsent: no })).toMatchObject({ ok: false, error: "no_consent" });
  });
});

describe("portions (AC-PLN-13)", () => {
  it("changes only that person's portion, within limits, without touching ingredients", async () => {
    const plan = await makePlan(couple());
    const meal = plan.meals.find((m) => m.personIds.length === 2)!;
    const r = changePortion(plan, mealKey(meal), "asha", "larger", { actorId: "cust1", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error(r.error);
    const after = r.plan.meals.find((m) => mealKey(m) === mealKey(meal))!;
    expect(after.portions.asha).toBeGreaterThan(meal.portions.asha);
    expect(after.portions.asha).toBeLessThanOrEqual(2);
    expect(after.portions.rohan).toBe(meal.portions.rohan);
    expect(after.lines).toEqual(meal.lines);
    expect(after.nutritionPerPerson.asha.kcal).toBeCloseTo(computeNutrition(meal.lines, ingredients, after.portions.asha).kcal, 6);
    expect(r.record).toMatchObject({ kind: "portion", oldName: meal.name, newName: meal.name });
    const small = changePortion(plan, mealKey(meal), "asha", "smaller", { actorId: "c", now: EARLY, ingredients, hasConsent: yes });
    if (!small.ok) throw new Error("setup");
    expect(small.plan.meals.find((m) => mealKey(m) === mealKey(meal))!.portions.asha).toBeLessThan(meal.portions.asha);
  });
  it("refuses after the cut-off or for someone who does not eat the meal", async () => {
    const plan = await makePlan(couple());
    const meal = plan.meals[0];
    expect(changePortion(plan, mealKey(meal), "asha", "larger", { actorId: "c", now: LATE, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "after_cutoff" });
    expect(changePortion(plan, mealKey(meal), "nobody", "larger", { actorId: "c", now: EARLY, ingredients, hasConsent: yes })).toMatchObject({ ok: false, error: "not_an_eater" });
  });
  it("normal returns to the portion from the person's own target", async () => {
    const plan = await makePlan();
    const meal = plan.meals.find((m) => m.slot === "lunch")!;
    const t = calculateTargets(plan.people[0]).kcal * SLOT_SHARE.lunch;
    const r = changePortion(plan, mealKey(meal), "asha", "normal", { actorId: "c", now: EARLY, ingredients, hasConsent: yes });
    if (!r.ok) throw new Error("setup");
    const k = r.plan.meals.find((m) => mealKey(m) === mealKey(meal))!.nutritionPerPerson.asha.kcal;
    expect(Math.abs(k - t) / t).toBeLessThan(0.25);
  });
});

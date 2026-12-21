import { describe, expect, it } from "vitest";
import { EARLY, couple, engine, ingredients, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { MemoryReviewPort } from "./test-helpers";
import { createPlanReviewService } from "./service";

async function setup(over = {}) {
  const plan = { ...(await makePlan(couple())), ...over };
  const port = new MemoryReviewPort(plan);
  const svc = createPlanReviewService({ port, engine: engine(), ingredients, now: () => EARLY });
  return { plan, port, svc };
}

describe("review service (AC-PLN-10, 16, 21, 24, 25)", () => {
  it("a chosen swap and its evidence are saved together", async () => {
    const { plan, port, svc } = await setup();
    const meal = plan.meals.find((m) => m.slot === "lunch")!;
    const opts = await svc.swapOptions(plan.id, mealKey(meal));
    if (!opts.ok) throw new Error(opts.error);
    const r = await svc.chooseSwap(plan.id, mealKey(meal), 0, "cust1");
    expect(r.ok).toBe(true);
    expect(port.stored().meals.some((m) => m.name === opts.options[0].meal.name)).toBe(true);
    expect(port.swaps.length).toBe(1);
  });
  it("if the save fails neither the plan nor the evidence changes", async () => {
    const { plan, port, svc } = await setup();
    const meal = plan.meals.find((m) => m.slot === "lunch")!;
    port.failNextSave = true;
    const r = await svc.chooseSwap(plan.id, mealKey(meal), 0, "cust1");
    expect(r).toMatchObject({ ok: false, error: "save_failed" });
    expect(port.swaps.length).toBe(0);
    expect(port.stored().meals.map((m) => m.name)).toEqual(plan.meals.map((m) => m.name));
  });
  it("a meal skipped after the options were fetched is not brought back by choosing one", async () => {
    const { plan, port, svc } = await setup();
    const meal = plan.meals.find((m) => m.slot === "lunch")!;
    const opts = await svc.swapOptions(plan.id, mealKey(meal));
    if (!opts.ok) throw new Error(opts.error);
    await svc.skip(plan.id, mealKey(meal));
    expect(await svc.chooseSwap(plan.id, mealKey(meal), 0, "cust1")).toMatchObject({ ok: false, error: "meal_skipped" });
    expect(port.stored().meals.find((m) => mealKey(m) === mealKey(meal))?.skip?.reason).toBe("skipped");
  });
  it("options fetched before an allergy was added are checked again when chosen (review: stale option)", async () => {
    const { plan, port, svc } = await setup();
    const meal = plan.meals.find((m) => m.slot === "lunch")!;
    const opts = await svc.swapOptions(plan.id, mealKey(meal));
    if (!opts.ok) throw new Error(opts.error);
    const index = opts.options.findIndex((o) => o.meal.lines.some((l) => (ingredients[l.ingredientId]?.allergens ?? []).length > 0));
    if (index < 0) throw new Error("no offered option has an allergen-tagged ingredient to provoke");
    const allergen = opts.options[index].meal.lines.flatMap((l) => ingredients[l.ingredientId]?.allergens ?? [])[0];
    port.replace({ ...plan, people: plan.people.map((p) => ({ ...p, allergies: [{ allergen, severity: "severe" as const }] })) });
    expect(await svc.chooseSwap(plan.id, mealKey(meal), index, "cust1")).toMatchObject({ ok: false, error: "unsafe_option" });
    expect(port.swaps.length).toBe(0);
  });
  it("a person without consent cannot have a portion changed (review: consent)", async () => {
    const { plan, port, svc } = await setup();
    const meal = plan.meals.find((m) => m.personIds.includes("rohan"))!;
    port.consent.delete("rohan");
    expect(await svc.setPortion(plan.id, mealKey(meal), "asha", "larger", "cust1")).toMatchObject({ ok: false, error: "no_consent" });
  });
  it("a choice that does not exist is refused", async () => {
    const { plan, svc } = await setup();
    expect(await svc.chooseSwap(plan.id, mealKey(plan.meals[0]), 7, "c")).toMatchObject({ ok: false, error: "no_such_option" });
  });
  it("pause skips meals and notifies once; a second identical pause is refused", async () => {
    const { plan, port, svc } = await setup();
    const r = await svc.pause(plan.id, { start: "2026-12-22", end: "2026-12-23" });
    expect(r.ok).toBe(true);
    expect(port.notices.length).toBe(1);
    expect(await svc.pause(plan.id, { start: "2026-12-22", end: "2026-12-23" })).toMatchObject({ ok: false, error: "overlaps" });
  });
  it("confirm reads consent from the port and withdrawn consent blocks it", async () => {
    const { plan, port, svc } = await setup();
    port.consent.delete("rohan");
    const blocked = await svc.confirm(plan.id, "cust1");
    expect(blocked.ok).toBe(false);
    port.consent.add("rohan");
    expect((await svc.confirm(plan.id, "cust1")).ok).toBe(true);
    expect((await svc.confirm(plan.id, "cust1")).ok).toBe(true);
    expect(port.confirmRecords.length).toBe(1);
  });
  it("a withdrawn person's meals are held on a confirmed plan (AC-PLN-24)", async () => {
    const { plan, port, svc } = await setup();
    await svc.confirm(plan.id, "cust1");
    port.consent.delete("rohan");
    const held = await svc.heldMeals(plan.id);
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((m) => m.personIds.includes("rohan"))).toBe(true);
    expect(held.some((m) => m.personIds.includes("asha") && !m.personIds.includes("rohan"))).toBe(false);
  });
});

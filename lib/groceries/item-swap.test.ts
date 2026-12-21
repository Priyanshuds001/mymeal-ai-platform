import { describe, expect, it, vi } from "vitest";
import { basePerson } from "../domain/fixtures";
import { sampleIngredients as ing } from "../domain/sample-ingredients";
import type { Person } from "../domain/types";
import { proposeItemSwap, proposeSwap, type SwapMeal } from "./swap";
import { proposeForItem, type SwapDeps } from "./swap-route";

const eater = (over: Partial<Person> = {}): Person => ({ ...basePerson, id: "a", ...over });
const meal = (grams: number, over: Partial<SwapMeal> = {}): SwapMeal => ({
  lines: [{ ingredientId: "paneer", grams }, { ingredientId: "tomato", grams: 100 }],
  eaters: [eater()],
  servings: 2,
  ...over,
});

describe("AC-UNA-02 one swap for the whole item, checked against every remaining meal", () => {
  it("offers one replacement and adds the grams of every meal, scaled by servings", () => {
    const one = proposeSwap({ lines: meal(150).lines, unavailableId: "paneer", eaters: [eater()], ingredients: ing });
    const r = proposeItemSwap({ meals: [meal(150), meal(150)], unavailableId: "paneer", ingredients: ing });
    expect(r.ok && one.ok).toBe(true);
    if (!r.ok || !one.ok) return;
    expect(r.swap.ingredientId).not.toBe("paneer");
    expect(r.swap.grams).toBe(one.swap.grams * 2 * 2); // two meals, two servings each
    expect(r.swap.reason).toMatch(/^Allergen check passed, protein \d+ g per serving$/);
  });
  it("offers nothing when the item is in no remaining meal", () => {
    const r = proposeItemSwap({ meals: [{ lines: [{ ingredientId: "tomato", grams: 100 }], eaters: [eater()], servings: 1 }], unavailableId: "paneer", ingredients: ing });
    expect(r.ok).toBe(false);
  });
  it("offers nothing when a replacement is unsafe for one meal's eaters, even if safe for another's", () => {
    const strict = meal(150, { eaters: [eater({ allergies: [{ allergen: "soy", severity: "severe" }, { allergen: "milk", severity: "mild" }] })] });
    const r = proposeItemSwap({ meals: [meal(150), strict], unavailableId: "paneer", ingredients: ing });
    expect(r).toEqual({ ok: false, message: "No safe swap found. Your cook and our team will be told." });
  });
  it("refuses when an eater has an allergy the system could not map (SAF-12)", () => {
    expect(proposeItemSwap({ meals: [meal(150, { eaters: [eater({ unmappedAllergies: ["kiwi"] })] })], unavailableId: "paneer", ingredients: ing }).ok).toBe(false);
  });
});

describe("AC-UNA-02/04 the swap route logic", () => {
  const deps = (over: Partial<SwapDeps> = {}): SwapDeps => ({
    unavailableItem: vi.fn(async () => ({ ingredientId: "paneer" })),
    remainingMeals: vi.fn(async () => [meal(150)]),
    ingredients: ing,
    propose: vi.fn(async () => ({ ok: true as const, swapId: "s1" })),
    ...over,
  });

  it("stores a proposal made by the safety check and returns what the screen shows", async () => {
    const d = deps();
    const r = await proposeForItem(d, "item-1");
    expect(r.status).toBe("ok");
    expect(d.propose).toHaveBeenCalledTimes(1);
    const args = (d.propose as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(args[0]).toBe("item-1");
    expect(args[1]).toMatchObject({ ingredientId: expect.any(String), grams: expect.any(Number), reason: expect.stringMatching(/^Allergen check passed/) });
    if (r.status === "ok") expect(r.swap).toMatchObject({ swapId: "s1", name: expect.any(String), grams: expect.any(Number) });
  });
  it("says not_found without reading any meal when the item is not the caller's or not unavailable", async () => {
    const d = deps({ unavailableItem: vi.fn(async () => null) });
    expect(await proposeForItem(d, "item-1")).toEqual({ status: "not_found" });
    expect(d.remainingMeals).not.toHaveBeenCalled();
    expect(d.propose).not.toHaveBeenCalled();
  });
  it("offers no swap and stores nothing when none passes for everyone", async () => {
    const strict = meal(150, { eaters: [eater({ allergies: [{ allergen: "soy", severity: "severe" }, { allergen: "milk", severity: "mild" }] })] });
    const d = deps({ remainingMeals: vi.fn(async () => [strict]) });
    const r = await proposeForItem(d, "item-1");
    expect(r).toEqual({ status: "none", message: "No safe swap found. Your cook and our team will be told." });
    expect(d.propose).not.toHaveBeenCalled();
  });
  it("says try_again when the plan cannot be read or the proposal cannot be saved", async () => {
    expect(await proposeForItem(deps({ remainingMeals: vi.fn(async () => null) }), "i")).toEqual({ status: "try_again" });
    expect(await proposeForItem(deps({ propose: vi.fn(async () => ({ ok: false as const })) }), "i")).toEqual({ status: "try_again" });
    expect(await proposeForItem(deps({ remainingMeals: vi.fn(async () => { throw new Error("down"); }) }), "i")).toEqual({ status: "try_again" });
  });
});

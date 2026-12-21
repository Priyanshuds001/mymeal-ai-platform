import { describe, expect, it } from "vitest";
import { sampleIngredients } from "../domain/sample-ingredients";
import { basePerson } from "../domain/fixtures";
import type { Person } from "../domain/types";
import { buildList, formatQuantity } from "./list";
import { counts, countLines, nextState, type ItemState } from "./status";
import { pantryView, stockWord } from "./pantry";
import { proposeSwap } from "./swap";

const ing = sampleIngredients;
const meal = (day: number, lines: { ingredientId: string; grams: number }[], skip = false) => ({ day, slot: "lunch", totalLines: lines, ...(skip ? { skip: { reason: "skipped" as const } } : {}) });

describe("AC-GRO-02 quantities add up across the week", () => {
  it("adds the same ingredient over meals and ignores skipped meals", () => {
    const list = buildList(
      [meal(0, [{ ingredientId: "onion", grams: 300 }, { ingredientId: "paneer", grams: 400 }]), meal(1, [{ ingredientId: "onion", grams: 900 }]), meal(2, [{ ingredientId: "onion", grams: 5000 }], true)],
      ing,
      {},
    );
    expect(list.find((i) => i.ingredientId === "onion")!.grams).toBe(1200);
    expect(list.find((i) => i.ingredientId === "paneer")!.grams).toBe(400);
  });
  it("shows buyable units: grams to kg, millilitres to litres, rounded up", () => {
    expect(formatQuantity(1180, "g")).toBe("1.2 kg");
    expect(formatQuantity(880, "g")).toBe("900 g");
    expect(formatQuantity(2000, "g")).toBe("2 kg");
    expect(formatQuantity(480, "ml")).toBe("500 ml");
    expect(formatQuantity(1500, "ml")).toBe("1.5 l");
  });
  it("uses millilitres for oils and milk, and groups items as the design does", () => {
    const list = buildList([meal(0, [{ ingredientId: "sunflower_oil", grams: 480 }, { ingredientId: "wheat_flour", grams: 2000 }, { ingredientId: "tomato", grams: 1000 }, { ingredientId: "curd", grams: 1000 }])], ing, {});
    const by = Object.fromEntries(list.map((i) => [i.ingredientId, i]));
    expect(by.sunflower_oil.quantity).toBe("500 ml");
    expect(by.tomato.category).toBe("Vegetables");
    expect(by.curd.category).toBe("Dairy and protein");
    expect(by.wheat_flour.category).toBe("Pantry");
  });
  it("lists items in the order Vegetables, Dairy and protein, Pantry", () => {
    const list = buildList([meal(0, [{ ingredientId: "wheat_flour", grams: 500 }, { ingredientId: "curd", grams: 500 }, { ingredientId: "tomato", grams: 500 }])], ing, {});
    expect(list.map((i) => i.category)).toEqual(["Vegetables", "Dairy and protein", "Pantry"]);
  });
  it("puts an ingredient the Pantry says is in stock at home, not to buy", () => {
    const list = buildList([meal(0, [{ ingredientId: "onion", grams: 300 }, { ingredientId: "paneer", grams: 400 }])], ing, { onion: "in_stock" });
    expect(list.find((i) => i.ingredientId === "onion")!.atHome).toBe(true);
    expect(list.find((i) => i.ingredientId === "paneer")!.atHome).toBe(false);
  });
  it("skips an ingredient that is not in the verified table rather than guessing", () => {
    expect(buildList([meal(0, [{ ingredientId: "unicorn", grams: 100 }])], ing, {})).toEqual([]);
  });
});

describe("AC-GRO-03 item states and counts", () => {
  it("allows the moves of the design and no others", () => {
    expect(nextState("to_buy", "mark_ready")).toBe("ready");
    expect(nextState("ready", "undo")).toBe("to_buy");
    expect(nextState("to_buy", "mark_unavailable")).toBe("unavailable");
    expect(nextState("unavailable", "use_swap")).toBe("swapped");
    expect(nextState("unavailable", "keep")).toBe("to_buy");
    expect(nextState("swapped", "undo")).toBeNull();
    expect(nextState("to_buy", "use_swap")).toBeNull();
  });
  it("counts ready against the list; a swapped item leaves the list", () => {
    const states: ItemState[] = ["ready", "ready", "to_buy", "to_buy", "unavailable", "to_buy", "to_buy", "swapped"];
    expect(counts(states)).toEqual({ ready: 2, total: 7, left: 5 });
    expect(countLines(counts(states))).toEqual({ ready: "2 of 7 ready", left: "5 items left to buy" });
    expect(countLines({ ready: 0, total: 1, left: 1 }).left).toBe("1 item left to buy");
  });
});

describe("AC-UNA-02 a safe swap is checked against everyone who eats the meal", () => {
  const eater = (over: Partial<Person>): Person => ({ ...basePerson, ...over });
  const lines = [{ ingredientId: "paneer", grams: 150 }, { ingredientId: "tomato", grams: 100 }];

  it("offers a swap that is not the unavailable item and passes the diet rules", () => {
    const r = proposeSwap({ lines, unavailableId: "paneer", eaters: [eater({ id: "a" })], ingredients: ing });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.swap.ingredientId).not.toBe("paneer");
    expect(["egg", "chicken", "mutton", "fish_rohu"]).not.toContain(r.swap.ingredientId);
    expect(r.swap.reason).toMatch(/^Allergen check passed, protein \d+ g per serving$/);
    expect(r.swap.grams).toBeGreaterThan(0);
  });
  it("never offers an allergen one of the eaters has, even if another eater is fine", () => {
    const r = proposeSwap({ lines, unavailableId: "paneer", eaters: [eater({ id: "a" }), eater({ id: "b", allergies: [{ allergen: "soy", severity: "severe" }] })], ingredients: ing });
    if (r.ok) expect(sampleIngredients[r.swap.ingredientId].allergens).not.toContain("soy");
  });
  it("offers nothing when no candidate is safe for everyone, and says so", () => {
    const r = proposeSwap({ lines, unavailableId: "paneer", eaters: [eater({ id: "a", allergies: [{ allergen: "soy", severity: "severe" }, { allergen: "milk", severity: "mild" }] })], ingredients: ing });
    expect(r).toEqual({ ok: false, message: "No safe swap found. Your cook and our team will be told." });
  });
  it("refuses when an eater has an allergy the system could not map (SAF-12)", () => {
    const r = proposeSwap({ lines, unavailableId: "paneer", eaters: [eater({ id: "a", unmappedAllergies: ["kiwi"] })], ingredients: ing });
    expect(r.ok).toBe(false);
  });
  it("respects an upvas day: only upvas-allowed ingredients", () => {
    const r = proposeSwap({ lines: [{ ingredientId: "paneer", grams: 150 }], unavailableId: "paneer", eaters: [eater({ id: "a", fastingToday: "upvas_food" })], ingredients: ing });
    if (r.ok) expect(sampleIngredients[r.swap.ingredientId].upvasAllowed).toBe(true);
  });
  it("refuses an unknown unavailable ingredient or one that is not in the meal", () => {
    expect(proposeSwap({ lines, unavailableId: "unicorn", eaters: [eater({ id: "a" })], ingredients: ing }).ok).toBe(false);
    expect(proposeSwap({ lines, unavailableId: "tofu", eaters: [eater({ id: "a" })], ingredients: ing }).ok).toBe(false);
  });
});

describe("AC-PAN-02 the cook's jar levels in the customer's three words", () => {
  it("maps Finished to Out, Almost gone and Low to Low, Half and Full to In stock", () => {
    expect(stockWord("finished")).toBe("out");
    expect(stockWord("almost_gone")).toBe("low");
    expect(stockWord("low")).toBe("low");
    expect(stockWord("half")).toBe("in_stock");
    expect(stockWord("full")).toBe("in_stock");
  });
  it("counts In stock, Low and Out, filters, and lists what can be added to groceries", () => {
    const v = pantryView([
      { ingredientId: "sunflower_oil", level: "low", left: "150 ml" },
      { ingredientId: "paneer", level: "finished", left: null },
      { ingredientId: "onion", level: "full", left: "2 kg" },
    ], ing, new Set(["paneer"]));
    expect(v.counts).toEqual({ in_stock: 1, low: 1, out: 1 });
    expect(v.items.find((i) => i.ingredientId === "paneer")!.neededForFast).toBe(true);
    expect(v.addable.map((i) => i.ingredientId).sort()).toEqual(["paneer", "sunflower_oil"]);
    expect(v.addLabel).toBe("Add 2 items to groceries");
  });
  it("says the kitchen has not been checked when there is no stock check", () => {
    expect(pantryView([], ing, new Set()).emptyText).toBe("Your cook has not checked the kitchen yet.");
  });
});

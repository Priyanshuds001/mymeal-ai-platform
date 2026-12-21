import { describe, expect, it } from "vitest";
import { sampleIngredients } from "../domain/sample-ingredients";
import { basePerson } from "../domain/fixtures";
import type { Person } from "../domain/types";
import { buildList, formatQuantity } from "./list";
import { counts, countLines, nextState, type ItemState } from "./status";
import { pantryView, stockWord } from "./pantry";
import { proposeSwap } from "./swap";
import { groceryView, pantryScreen, weekRange, type GroceryRow } from "./view";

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

describe("AC-GRO-01, 03, UNA-01 the Groceries screen's view of the saved list", () => {
  const row = (over: Partial<GroceryRow>): GroceryRow => ({ item_id: "i", ingredient_id: "onion", name: "Onion", grams: 1000, state: "to_buy", from_pantry: false, swap_id: null, swap_name: null, swap_grams: null, swap_reason: null, sent_to_cook_at: null, ...over });
  const rows: GroceryRow[] = [
    row({ item_id: "1", ingredient_id: "onion", name: "Onion", grams: 1200, state: "ready" }),
    row({ item_id: "2", ingredient_id: "tomato", name: "Tomato", grams: 1000, state: "ready" }),
    row({ item_id: "3", ingredient_id: "spinach", name: "Spinach (palak)", grams: 500 }),
    row({ item_id: "4", ingredient_id: "paneer", name: "Paneer", grams: 900, state: "unavailable", swap_id: "s1", swap_name: "Tofu", swap_grams: 700, swap_reason: "Allergen check passed, protein 33 g per serving" }),
    row({ item_id: "5", ingredient_id: "curd", name: "Curd (dahi)", grams: 1000 }),
    row({ item_id: "6", ingredient_id: "wheat_flour", name: "Wheat flour (atta)", grams: 2000 }),
    row({ item_id: "7", ingredient_id: "sunflower_oil", name: "Sunflower oil", grams: 500 }),
    row({ item_id: "8", ingredient_id: "potato", name: "Potato", grams: 300, state: "swapped" }),
  ];
  const v = groceryView(rows, sampleIngredients, { people: 3, startDate: "2026-12-21" });

  it("groups by category in the design's order and leaves swapped items off", () => {
    expect(v.sections.map((s) => s.title)).toEqual(["Vegetables", "Dairy and protein", "Pantry"]);
    expect(v.sections[0].items.map((i) => i.name)).toEqual(["Onion", "Spinach (palak)", "Tomato"]);
    expect(v.sections.flatMap((s) => s.items).some((i) => i.id === "8")).toBe(false);
  });
  it("says how many are ready and how many are left, with the progress bar share", () => {
    expect(v.readyLine).toBe("2 of 7 ready");
    expect(v.leftLine).toBe("5 items left to buy");
    expect(v.progress).toBeCloseTo(2 / 7);
  });
  it("shows quantities rounded up to buyable amounts, litres and kilos from 1000", () => {
    const q = Object.fromEntries(v.sections.flatMap((s) => s.items).map((i) => [i.id, i.quantity]));
    expect(q).toMatchObject({ "1": "1.2 kg", "2": "1 kg", "3": "500 g", "4": "900 g", "6": "2 kg", "7": "500 ml" });
  });
  it("describes the header as the design does", () => {
    expect(v.subtitle).toBe("For 3 people · 21 to 27 Dec");
    expect(weekRange("2026-12-28")).toBe("28 Dec to 3 Jan");
  });
  it("shows the offer under an unavailable item, with Use and Keep buttons named for the items", () => {
    const p = v.sections[1].items.find((i) => i.id === "4")!;
    expect(p.state).toBe("unavailable");
    expect(p.offer).toEqual({ swapId: "s1", lead: "Paneer is unavailable.", tail: "Suggested swap: tofu, 700 g. Allergen check passed, protein 33 g per serving.", useLabel: "Use tofu", keepLabel: "Keep paneer" });
  });
  it("has no offer text for an unavailable item until the server has one", () => {
    const w = groceryView([row({ item_id: "9", ingredient_id: "paneer", name: "Paneer", grams: 900, state: "unavailable" })], sampleIngredients, { people: 1, startDate: "2026-12-21" });
    expect(w.sections[0].items[0].offer).toBeNull();
  });
  it("marks an item added from the Pantry, which has no quantity of its own", () => {
    const w = groceryView([row({ item_id: "9", ingredient_id: "sunflower_oil", name: "Sunflower oil", grams: 0, from_pantry: true })], sampleIngredients, { people: 1, startDate: "2026-12-21" });
    expect(w.sections[0].items[0]).toMatchObject({ fromPantry: true, quantity: "Top up" });
  });
  it("reports an empty list and whether the list went to the cook", () => {
    expect(groceryView([], sampleIngredients, { people: 1, startDate: "2026-12-21" }).empty).toBe(true);
    expect(groceryView([row({ sent_to_cook_at: "2026-12-22T05:00:00Z" })], sampleIngredients, { people: 1, startDate: "2026-12-21" }).sentToCook).toBe(true);
    expect(v.sentToCook).toBe(false);
  });
});

describe("AC-PAN-01 to 04 the Pantry screen's view", () => {
  const stock = [
    { ingredient_id: "sunflower_oil", name: "Sunflower oil", level: "low", left_text: "150 ml", checked_at: "2026-12-17T08:00:00Z", checked_by_name: "Sunita" },
    { ingredient_id: "wheat_flour", name: "Wheat flour (atta)", level: "almost_gone", left_text: "1.2 kg", checked_at: "2026-12-17T08:00:00Z", checked_by_name: "Sunita" },
    { ingredient_id: "paneer", name: "Paneer", level: "finished", left_text: null, checked_at: "2026-12-16T08:00:00Z", checked_by_name: "Sunita" },
    { ingredient_id: "onion", name: "Onion", level: "full", left_text: "2 kg", checked_at: "2026-12-17T08:00:00Z", checked_by_name: "Sunita" },
  ] as const;
  const v = pantryScreen([...stock], sampleIngredients, new Set(["paneer"]));

  it("counts in stock, low and out, and says who checked and when", () => {
    expect(v.counts).toEqual({ in_stock: 1, low: 2, out: 1 });
    expect(v.checkedLine).toBe("Checked 17 Dec by Sunita");
  });
  it("lists low and out first, then in stock, and offers to add the low and out ones", () => {
    expect(v.items.map((i) => i.word)).toEqual(["low", "low", "out", "in_stock"]);
    expect(v.addLabel).toBe("Add 3 items to groceries");
    expect(v.items.find((i) => i.name === "Paneer")?.left).toBe("None · needed for upvas");
  });
  it("says so when the cook has not checked the kitchen yet", () => {
    const e = pantryScreen([], sampleIngredients, new Set());
    expect(e.checkedLine).toBeNull();
    expect(e.emptyText).toBe("Your cook has not checked the kitchen yet.");
    expect(e.addLabel).toBeNull();
  });
});

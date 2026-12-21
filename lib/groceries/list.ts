import type { Ingredient, RecipeLine } from "../domain/types";

export type Category = "Vegetables" | "Dairy and protein" | "Pantry";
export type Unit = "g" | "ml";
export type StockWord = "in_stock" | "low" | "out";

export const CATEGORY_ORDER: Category[] = ["Vegetables", "Dairy and protein", "Pantry"];

/** Liquids are bought by volume; the table stores grams, and 1 g is taken as 1 ml for these. */
const LIQUIDS = new Set(["sunflower_oil", "groundnut_oil", "milk", "buttermilk"]);
const DAIRY_AND_PROTEIN = new Set(["milk", "curd", "paneer", "ghee", "buttermilk", "egg", "chicken", "mutton", "fish_rohu", "tofu", "soy_chunks"]);
const VEGETABLES = new Set(["tomato", "spinach", "cauliflower", "cabbage", "brinjal", "okra", "bottle_gourd", "pumpkin", "green_peas", "capsicum", "cucumber", "coriander_leaves", "green_chilli", "ginger", "garlic", "onion", "carrot", "beetroot", "radish", "potato", "sweet_potato"]);

export const unitOf = (id: string): Unit => (LIQUIDS.has(id) ? "ml" : "g");

export function categoryOf(ing: Ingredient): Category {
  if (DAIRY_AND_PROTEIN.has(ing.id)) return "Dairy and protein";
  if (ing.fruit || VEGETABLES.has(ing.id) || ing.groups.includes("root_vegetable")) return "Vegetables";
  return "Pantry";
}

/** Rounds up to a buyable amount (50 under a kilo, 100 above) and shows kg or litres from 1000. Pack sizes per ingredient wait for the product owner (spec 011 Needs from you). */
export function formatQuantity(amount: number, unit: Unit): string {
  const step = amount < 1000 ? 50 : 100;
  const rounded = Math.ceil(amount / step) * step;
  if (rounded < 1000) return `${rounded} ${unit}`;
  const big = Math.round((rounded / 1000) * 10) / 10;
  return `${big} ${unit === "g" ? "kg" : "l"}`;
}

export interface MealForList {
  totalLines: RecipeLine[];
  skip?: unknown;
}

export interface ListItem {
  ingredientId: string;
  name: string;
  grams: number;
  unit: Unit;
  quantity: string;
  category: Category;
  /** The Pantry says it is in stock, so it is not to buy. */
  atHome: boolean;
}

/** AC-GRO-02: what the week's meals need. Skipped and paused meals add nothing; an ingredient not in the verified table is left out, never guessed. */
export function buildList(meals: MealForList[], ingredients: Record<string, Ingredient>, stock: Record<string, StockWord>): ListItem[] {
  const total = new Map<string, number>();
  for (const m of meals) {
    if (m.skip) continue;
    for (const l of m.totalLines) total.set(l.ingredientId, (total.get(l.ingredientId) ?? 0) + l.grams);
  }
  const items: ListItem[] = [];
  for (const [id, grams] of total) {
    const ing = ingredients[id];
    if (!ing || !(grams > 0)) continue;
    const unit = unitOf(id);
    items.push({ ingredientId: id, name: ing.name, grams, unit, quantity: formatQuantity(grams, unit), category: categoryOf(ing), atHome: stock[id] === "in_stock" });
  }
  return items.sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.name.localeCompare(b.name));
}

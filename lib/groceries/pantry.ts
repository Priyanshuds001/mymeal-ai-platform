import type { Ingredient } from "../domain/types";
import type { StockWord } from "./list";

/** The jar levels the cook sets in the stock step (spec 008 AC-COOK-30). */
export type JarLevel = "finished" | "almost_gone" | "low" | "half" | "full";

const WORDS: Record<JarLevel, StockWord> = { finished: "out", almost_gone: "low", low: "low", half: "in_stock", full: "in_stock" };
export const stockWord = (level: JarLevel): StockWord => WORDS[level];

export interface StockRow {
  ingredientId: string;
  level: JarLevel;
  /** What is left, as the cook entered it ("150 ml"), or null. */
  left: string | null;
}

export interface PantryItem {
  ingredientId: string;
  name: string;
  word: StockWord;
  left: string;
  /** Needed for a fasting day (AC-PAN-04). */
  neededForFast: boolean;
}

/** AC-PAN-01 to 04: counts, filters and what can be added to the grocery list. `fastNeeds` holds ingredient ids a fasting day needs. */
export function pantryView(rows: StockRow[], ingredients: Record<string, Ingredient>, fastNeeds: Set<string>) {
  const items: PantryItem[] = [];
  for (const r of rows) {
    const ing = ingredients[r.ingredientId];
    if (!ing) continue;
    const word = stockWord(r.level);
    const fast = fastNeeds.has(r.ingredientId);
    const left = r.left ?? (word === "out" ? "None" : "Some left");
    items.push({ ingredientId: r.ingredientId, name: ing.name, word, left: fast && word === "out" ? `${left} · needed for upvas` : left, neededForFast: fast });
  }
  const c = { in_stock: 0, low: 0, out: 0 };
  for (const i of items) c[i.word] += 1;
  const addable = items.filter((i) => i.word !== "in_stock");
  return {
    counts: c,
    items,
    addable,
    addLabel: addable.length ? `Add ${addable.length} ${addable.length === 1 ? "item" : "items"} to groceries` : null,
    emptyText: rows.length ? null : "Your cook has not checked the kitchen yet.",
  };
}

export const filterItems = (items: PantryItem[], filter: "all" | "low" | "out"): PantryItem[] => (filter === "all" ? items : items.filter((i) => i.word === filter));

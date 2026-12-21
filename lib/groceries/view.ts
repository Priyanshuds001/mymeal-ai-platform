import type { Ingredient } from "../domain/types";
import { CATEGORY_ORDER, categoryOf, formatQuantity, unitOf, type Category } from "./list";
import { filterItems, pantryView, type JarLevel, type PantryItem } from "./pantry";
import { countLines, counts, type ItemState } from "./status";

export { filterItems };

/** One row of the database's `my_grocery` function (spec 011 part 2). */
export interface GroceryRow {
  item_id: string;
  ingredient_id: string;
  name: string;
  grams: number;
  state: ItemState;
  from_pantry: boolean;
  swap_id: string | null;
  swap_name: string | null;
  swap_grams: number | null;
  swap_reason: string | null;
  sent_to_cook_at: string | null;
}

export interface Offer {
  swapId: string;
  lead: string;
  tail: string;
  useLabel: string;
  keepLabel: string;
}

export interface GroceryItemView {
  id: string;
  ingredientId: string;
  name: string;
  quantity: string;
  state: ItemState;
  fromPantry: boolean;
  /** Only for an unavailable item the server has proposed a swap for. */
  offer: Offer | null;
}

/** "Spinach (palak)" reads "Spinach" inside a sentence. */
const plain = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/** "21 to 27 Dec", or "28 Dec to 3 Jan" when the week crosses a month: the design's header line. */
export function weekRange(startDate: string): string {
  const a = new Date(`${startDate}T00:00:00Z`);
  const b = new Date(a.getTime() + 6 * 86_400_000);
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} to ${DAY.format(b)}` : `${DAY.format(a)} to ${DAY.format(b)}`;
}

/** AC-GRO-01, 03, AC-UNA-01: the saved list as the Groceries screen shows it. A swapped item is gone from the list (its replacement is its own item). */
export function groceryView(rows: GroceryRow[], ingredients: Record<string, Ingredient>, meta: { people: number; startDate: string }) {
  const live = rows.filter((r) => r.state !== "swapped");
  const byName = Object.values(ingredients);

  const view = (r: GroceryRow): GroceryItemView => {
    const swapIng = r.swap_name ? byName.find((i) => i.name === r.swap_name) : undefined;
    const offer: Offer | null =
      r.state === "unavailable" && r.swap_id && r.swap_name && r.swap_grams !== null && r.swap_reason
        ? {
            swapId: r.swap_id,
            lead: `${plain(r.name)} is unavailable.`,
            tail: `Suggested swap: ${plain(r.swap_name).toLowerCase()}, ${formatQuantity(r.swap_grams, unitOf(swapIng?.id ?? ""))}. ${r.swap_reason}.`,
            useLabel: `Use ${plain(r.swap_name).toLowerCase()}`,
            keepLabel: `Keep ${plain(r.name).toLowerCase()}`,
          }
        : null;
    return {
      id: r.item_id,
      ingredientId: r.ingredient_id,
      name: r.name,
      quantity: r.from_pantry && r.grams === 0 ? "Top up" : formatQuantity(r.grams, unitOf(r.ingredient_id)),
      state: r.state,
      fromPantry: r.from_pantry,
      offer,
    };
  };

  const sections = CATEGORY_ORDER.map((title: Category) => ({
    title,
    items: live
      .filter((r) => (ingredients[r.ingredient_id] ? categoryOf(ingredients[r.ingredient_id]) : "Pantry") === title)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(view),
  })).filter((s) => s.items.length > 0);

  const c = counts(live.map((r) => r.state));
  const lines = countLines(c);
  return {
    sections,
    readyLine: lines.ready,
    leftLine: lines.left,
    progress: c.total ? c.ready / c.total : 0,
    subtitle: `For ${meta.people} ${meta.people === 1 ? "person" : "people"} · ${weekRange(meta.startDate)}`,
    empty: rows.length === 0,
    sentToCook: rows.some((r) => r.sent_to_cook_at !== null),
    anyReady: c.ready > 0,
  };
}

/** One row of the database's `my_pantry` function. */
export interface PantryRow {
  ingredient_id: string;
  name: string;
  level: JarLevel;
  left_text: string | null;
  checked_at: string;
  checked_by_name: string | null;
}

const RANK = { low: 0, out: 1, in_stock: 2 } as const;
const CHECKED = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

/** AC-PAN-01 to 04: the Pantry screen's counts, "Checked 17 Dec by Sunita", and the rows with the ones to restock first. */
export function pantryScreen(rows: PantryRow[], ingredients: Record<string, Ingredient>, fastNeeds: Set<string>) {
  const v = pantryView(rows.map((r) => ({ ingredientId: r.ingredient_id, level: r.level, left: r.left_text })), ingredients, fastNeeds);
  const items: PantryItem[] = [...v.items].sort((a, b) => RANK[a.word] - RANK[b.word] || a.name.localeCompare(b.name));
  const latest = rows.reduce<PantryRow | null>((best, r) => (!best || r.checked_at > best.checked_at ? r : best), null);
  const checkedLine = latest ? `Checked ${CHECKED.format(new Date(latest.checked_at))}${latest.checked_by_name ? ` by ${latest.checked_by_name}` : ""}` : null;
  return { counts: v.counts, items, addable: v.addable, addLabel: v.addLabel, emptyText: v.emptyText, checkedLine };
}

import { sampleIngredients } from "@core/domain/sample-ingredients";
import { buildList } from "@core/groceries/list";
import { stockWord } from "@core/groceries/pantry";
import { groceryView, pantryScreen, type GroceryRow, type PantryRow } from "@core/groceries/view";
import { callServer } from "./api";
import { loadPlan } from "./plan-data";
import { supabase } from "./supabase";

type Result<T = void> = { ok: true; value: T } | { ok: false; text: string };
const FAILED = "We could not save that. Nothing was changed. Please try again.";

/** The week's list. It is built from the confirmed plan and the Pantry, saved once, then read back with each item's state (spec 011 AC-GRO-01 to 04). */
export async function loadGrocery() {
  const plan = await loadPlan("current");
  const householdId = plan.ctx.householdId;
  const loaded = plan.ctx.loaded;
  if (!householdId || !loaded) return { kind: "no_plan" as const };
  const p = loaded.plan;
  if (p.status !== "confirmed" && p.status !== "in_progress") return { kind: "not_confirmed" as const };

  const pantry = await supabase.rpc("my_pantry", { p_household: householdId });
  if (pantry.error) throw new Error("pantry_unavailable");
  const stock: Record<string, ReturnType<typeof stockWord>> = {};
  for (const r of (pantry.data ?? []) as PantryRow[]) stock[r.ingredient_id] = stockWord(r.level);

  const wanted = buildList(p.meals, sampleIngredients, stock).filter((i) => !i.atHome).map((i) => ({ ingredient_id: i.ingredientId, grams: i.grams }));
  const saved = await supabase.rpc("save_grocery_list", { p_household: householdId, p_plan: p.id, p_items: wanted });
  if (saved.error) {
    console.warn("save_grocery_list failed", saved.error.code);
    throw new Error("grocery_unavailable");
  }
  const rows = await supabase.rpc("my_grocery", { p_household: householdId });
  if (rows.error) throw new Error("grocery_unavailable");
  const list = ((rows.data ?? []) as GroceryRow[]).map((r) => ({ ...r, grams: Number(r.grams), swap_grams: r.swap_grams === null ? null : Number(r.swap_grams) }));
  return { kind: "list" as const, householdId, view: groceryView(list, sampleIngredients, { people: p.people.length, startDate: p.startDate }) };
}
export type Grocery = Awaited<ReturnType<typeof loadGrocery>>;

async function call(fn: string, args: Record<string, unknown>): Promise<Result<unknown>> {
  try {
    const r = await supabase.rpc(fn, args);
    if (r.error) {
      console.warn(`${fn} failed`, r.error.code);
      return { ok: false, text: r.error.details === "sent_recently" ? "You sent the list a few minutes ago, so your cook has it. You can send it again in 5 minutes." : FAILED };
    }
    return { ok: true, value: r.data };
  } catch {
    return { ok: false, text: FAILED };
  }
}

export const setItem = (itemId: string, action: "mark_ready" | "mark_unavailable" | "undo" | "keep") => call("set_item_state", { p_item: itemId, p_action: action });
export const useSwap = (swapId: string) => call("apply_grocery_swap", { p_swap: swapId });

/** Asks the server for a checked replacement for an unavailable item. The server decides; the phone only shows the answer (AC-UNA-01). */
export async function askForSwap(itemId: string): Promise<Result<"offered" | string>> {
  const r = await callServer<{ status: "ok" | "none" | "not_found" | "try_again" | "save_failed" | "sign_in"; message?: string }>("/api/groceries/swap", { itemId });
  if (r.status === "ok") return { ok: true, value: "offered" };
  if (r.status === "none") return { ok: true, value: r.message ?? "No safe swap found. Your cook and our team will be told." };
  return { ok: false, text: "We could not look for a swap. Nothing was changed. Please try again." };
}

/** AC-GRO-05: tells the cook what is ready. Returns how many items were sent; 0 means nothing was ready or it was sent a moment ago. */
export async function sendToCook(householdId: string): Promise<Result<number>> {
  const r = await call("send_list_to_cook", { p_household: householdId });
  return r.ok ? { ok: true, value: Number(r.value) } : r;
}

/** The Pantry screen: counts, who checked and when, and the rows to restock first (AC-PAN-01 to 04). */
export async function loadPantry() {
  const plan = await loadPlan("current");
  const householdId = plan.ctx.householdId;
  if (!householdId) return { kind: "no_plan" as const };
  const r = await supabase.rpc("my_pantry", { p_household: householdId });
  if (r.error) throw new Error("pantry_unavailable");
  const p = plan.ctx.loaded?.plan;
  const fastDays = new Set((p?.fasting ?? []).map((f) => f.day));
  const fastNeeds = new Set<string>();
  for (const m of p?.meals ?? []) if (fastDays.has(m.day)) for (const l of m.totalLines) fastNeeds.add(l.ingredientId);
  // what is already on this week's list, so those rows open as "Added"
  const listed = await supabase.rpc("my_grocery", { p_household: householdId });
  const onList = new Set(((listed.data ?? []) as GroceryRow[]).map((i) => i.ingredient_id));
  return { kind: "pantry" as const, householdId, onList, view: pantryScreen((r.data ?? []) as PantryRow[], sampleIngredients, fastNeeds) };
}
export type PantryData = Awaited<ReturnType<typeof loadPantry>>;

/** AC-PAN-03: adds the low and out items to the grocery list as "top up". Returns how many were added. */
export async function addPantryToGroceries(householdId: string): Promise<Result<number>> {
  // the week's list is saved the first time it is read; adding from the Pantry must not need a visit to Groceries first
  await loadGrocery().catch(() => null);
  const r = await call("add_pantry_to_list", { p_household: householdId });
  return r.ok ? { ok: true, value: Number(r.value) } : r;
}

/** AC-PAN-03: the Add button on one low or out row. Returns 1 when it was added, 0 when it was already on the list. */
export async function addPantryItemToGroceries(householdId: string, ingredientId: string): Promise<Result<number>> {
  await loadGrocery().catch(() => null);
  const r = await call("add_pantry_item_to_list", { p_household: householdId, p_ingredient: ingredientId });
  return r.ok ? { ok: true, value: Number(r.value) } : r;
}

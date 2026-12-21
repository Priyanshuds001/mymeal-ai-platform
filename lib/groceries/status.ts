export type ItemState = "to_buy" | "ready" | "unavailable" | "swapped";
export type ItemAction = "mark_ready" | "mark_unavailable" | "undo" | "use_swap" | "keep";

const MOVES: Record<ItemState, Partial<Record<ItemAction, ItemState>>> = {
  to_buy: { mark_ready: "ready", mark_unavailable: "unavailable" },
  ready: { undo: "to_buy", mark_unavailable: "unavailable" },
  unavailable: { use_swap: "swapped", keep: "to_buy" },
  swapped: {},
};

/** The allowed moves of an item (AC-GRO-03). Null means the move is not allowed. */
export const nextState = (from: ItemState, action: ItemAction): ItemState | null => MOVES[from][action] ?? null;

/** A swapped item leaves the list (its replacement is a new item), so it is not counted. */
export function counts(states: ItemState[]): { ready: number; total: number; left: number } {
  const live = states.filter((s) => s !== "swapped");
  const ready = live.filter((s) => s === "ready").length;
  return { ready, total: live.length, left: live.length - ready };
}

export const countLines = (c: { ready: number; total: number; left: number }): { ready: string; left: string } => ({
  ready: `${c.ready} of ${c.total} ready`,
  left: `${c.left} ${c.left === 1 ? "item" : "items"} left to buy`,
});

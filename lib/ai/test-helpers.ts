import type { AiEngine } from "./engine";
import type { Ports, ReviewQueueItem } from "./ports";
import type { PlanRequest, StoredPlan, ValidationLogEntry } from "./types";

export interface MemoryPorts extends Ports {
  plans: StoredPlan[];
  entries: ValidationLogEntry[];
  items: ReviewQueueItem[];
  /** Number of calls made to store, log and queue. */
  touches(): number;
}

export function memoryPorts(): MemoryPorts {
  const plans: StoredPlan[] = [];
  const entries: ValidationLogEntry[] = [];
  const items: ReviewQueueItem[] = [];
  const held = new Set<string>();
  let touched = 0;
  let n = 0;
  return {
    plans,
    entries,
    items,
    touches: () => touched,
    store: { savePlan: async (p) => void (touched++, plans.push(p)) },
    log: { record: async (e) => void (touched++, entries.push(e)) },
    queue: { enqueue: async (i) => void (touched++, items.push(i)) },
    lock: {
      acquire: (k) => (held.has(k) ? false : (held.add(k), true)),
      release: (k) => void held.delete(k),
    },
    newId: () => `plan-${++n}`,
  };
}

export type Mutate = (raw: any, req: PlanRequest, call: number) => unknown | Promise<unknown>;

/** Wraps an engine so a test can corrupt, delay or replace what it returns. Records every request. */
export function wrapEngine(inner: AiEngine, mutate: Mutate): AiEngine & { calls: PlanRequest[] } {
  const calls: PlanRequest[] = [];
  return {
    calls,
    engineVersion: inner.engineVersion,
    promptVersion: inner.promptVersion,
    generatePlan: async (req) => {
      calls.push(req);
      return mutate(await inner.generatePlan(req), req, calls.length);
    },
    generateRecipe: (r) => inner.generateRecipe(r),
    suggestSubstitution: (r) => inner.suggestSubstitution(r),
  };
}

/** Adds a peanut line to every meal the predicate selects. */
export function addPeanut(raw: any, pick: (m: any) => boolean) {
  return {
    ...raw,
    meals: raw.meals.map((m: any) => (pick(m) ? { ...m, lines: [...m.lines, { ingredientId: "peanut", grams: 10 }] } : m)),
  };
}

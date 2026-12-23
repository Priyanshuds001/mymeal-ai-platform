/**
 * Where the back arrow goes: the screen the person came from. Visiting a screen that is already on the trail cuts the trail back to
 * it, so going back, saving a form and returning, or tapping a tab never makes a loop.
 */
export interface Visit {
  path: string;
  params: Record<string, string>;
}

const LIMIT = 30;

export function addVisit(trail: readonly Visit[], visit: Visit): Visit[] {
  const at = trail.findIndex((v) => v.path === visit.path);
  const kept = at >= 0 ? trail.slice(0, at) : trail;
  return [...kept, visit].slice(-LIMIT);
}

/**
 * Where a press of back goes. With nowhere recorded it takes `fallback` and forgets the screen being left, so that back on the
 * fallback does not return to it and go round for ever.
 */
export function backStep(trail: readonly Visit[], fallback: string): { trail: readonly Visit[]; to: Visit } {
  const previous = previousVisit(trail);
  return previous ? { trail, to: previous } : { trail: [], to: { path: fallback, params: {} } };
}

/** The screen before this one; null when the person opened the app here. */
export const previousVisit = (trail: readonly Visit[]): Visit | null => trail[trail.length - 2] ?? null;

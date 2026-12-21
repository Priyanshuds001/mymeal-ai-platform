/**
 * A small sliding-window counter for the family page (spec 011 AC-FAM-02: rate-limited per link and per address).
 *
 * It lives in the memory of one server process. On a host that runs several copies, or restarts often, each copy counts separately, so
 * the real limit is looser than the number written here. It slows guessing and flooding down; it is not a guarantee. The database's own
 * caps (open reports, choices only before the cook starts) are the hard limits. A shared counter is a later step if traffic needs it.
 */
export interface Limiter {
  /** True and counts the request when the key is under the limit inside the window; false and counts nothing when it is not. */
  allow(key: string, limit: number, windowMs: number): boolean;
  size(): number;
}

export function createLimiter(now: () => number = Date.now, maxKeys = 10_000): Limiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key, limit, windowMs) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((at) => t - at < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.delete(key); // re-insert so the map stays in least-recently-used order
      hits.set(key, recent);
      while (hits.size > maxKeys) {
        const oldest = hits.keys().next().value;
        if (oldest === undefined) break;
        hits.delete(oldest);
      }
      return true;
    },
    size: () => hits.size,
  };
}

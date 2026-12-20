import type { Role } from "./types";

export interface ProviderUser {
  id: string;
  role: Role;
  active: boolean;
  /** True when this sign-in created the account. */
  created: boolean;
}

/**
 * The thing that sends and checks mobile codes (Supabase phone auth behind an SMS gateway, in production).
 * Code length, single use and the 10-minute life are its settings. `intendedRole` is only used when the
 * number has no account yet: the server sets it, never the browser.
 */
export interface CodeProvider {
  sendCode(phone: string): Promise<void>;
  verifyCode(phone: string, code: string, intendedRole: Role): Promise<{ ok: false } | { ok: true; user: ProviderUser }>;
}

/**
 * Counters that must survive between serverless calls, so in production they live in Postgres
 * (`mymeal.throttle_hit`, `throttle_count`, `throttle_reset`). Windows slide: a hit counts for `windowSec` seconds.
 */
export interface Throttle {
  /** Records a hit unless `max` hits are already inside the window. Atomic. */
  tryHit(key: string, max: number, windowSec: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
  /** How many hits are inside the window, without adding one. */
  count(key: string, windowSec: number): Promise<{ count: number; retryAfterSec: number }>;
  reset(key: string): Promise<void>;
}

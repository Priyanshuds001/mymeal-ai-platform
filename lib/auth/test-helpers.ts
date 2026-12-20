import type { CodeProvider, ProviderUser, Throttle } from "./ports";
import type { Role } from "./types";

export function fakeClock(start = 1_000_000) {
  const c = { t: start, now: () => c.t, advance: (ms: number) => void (c.t += ms) };
  return c;
}

/** Same behaviour as mymeal.throttle_hit / throttle_count / throttle_reset, in memory. */
export function memoryThrottle(now: () => number): Throttle {
  const hits = new Map<string, number[]>();
  const live = (key: string, windowSec: number) => {
    const cutoff = now() - windowSec * 1000;
    const kept = (hits.get(key) ?? []).filter((t) => t > cutoff);
    hits.set(key, kept);
    return kept;
  };
  const wait = (kept: number[], windowSec: number) => Math.max(1, Math.ceil((kept[0] + windowSec * 1000 - now()) / 1000));
  return {
    async tryHit(key, max, windowSec) {
      const kept = live(key, windowSec);
      if (kept.length >= max) return { allowed: false, retryAfterSec: wait(kept, windowSec) };
      kept.push(now());
      return { allowed: true, retryAfterSec: 0 };
    },
    async count(key, windowSec) {
      const kept = live(key, windowSec);
      return { count: kept.length, retryAfterSec: kept.length ? wait(kept, windowSec) : 0 };
    },
    async reset(key) {
      hits.delete(key);
    },
  };
}

/**
 * Behaves like Supabase's phone code: the latest code works once, for 10 minutes. It records every call so a test can
 * prove that nothing was sent or checked when it should not have been.
 */
export class FakeCodeProvider implements CodeProvider {
  sent: string[] = [];
  verifyCalls = 0;
  users = new Map<string, ProviderUser>();
  private codes = new Map<string, { code: string; at: number }>();
  private n = 0;
  constructor(private now: () => number, readonly code = "123456") {}

  addUser(phone: string, role: Role, active = true): ProviderUser {
    const u = { id: `user-${++this.n}`, role, active, created: false };
    this.users.set(phone, u);
    return u;
  }

  async sendCode(phone: string) {
    this.sent.push(phone);
    this.codes.set(phone, { code: this.code, at: this.now() });
  }

  async verifyCode(phone: string, code: string, intendedRole: Role) {
    this.verifyCalls++;
    const c = this.codes.get(phone);
    if (!c || c.code !== code || this.now() - c.at > 600_000) return { ok: false as const };
    this.codes.delete(phone);
    let user = this.users.get(phone);
    if (!user) {
      user = { id: `user-${++this.n}`, role: intendedRole, active: true, created: true };
      this.users.set(phone, user);
    }
    return { ok: true as const, user };
  }
}

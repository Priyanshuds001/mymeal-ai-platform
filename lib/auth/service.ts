import { normalizeIndianMobile } from "./phone";
import type { CodeProvider, Throttle } from "./ports";
import type { App, Role } from "./types";

/** AC-AUTH-04, 05. Counted per number, and per caller address against SMS fraud. */
export const LIMITS = {
  requestsPer10Min: 3,
  requestsPerDay: 10,
  requestsPerIpPerHour: 20,
  wrongCodesBeforeLock: 5,
  lockSeconds: 15 * 60,
} as const;

export type RequestResult =
  | { ok: true }
  | { ok: false; reason: "invalid_number" }
  | { ok: false; reason: "too_many_requests"; retryAfterSec: number };

export type VerifyResult =
  | { ok: true; user: { id: string; role: Role; created: boolean } }
  | { ok: false; reason: "code_wrong" | "different_app" | "inactive" }
  | { ok: false; reason: "locked"; retryAfterSec: number };

export interface AuthDeps {
  provider: CodeProvider;
  throttle: Throttle;
  /** The roles that may use the app, when more than its own role may (applying to be a cook is done as a customer, AC-CKR-13). */
  mayEnter?: readonly Role[];
  /** Accepted so callers can share one clock with their throttle; the service itself keeps no time. */
  now?: () => number;
}

/** The mobile-code sign-in flow for customers and cooks. Staff do not use it. */
export function createAuthService({ provider, throttle, mayEnter }: AuthDeps) {
  const roleFor = (app: App): Role => (app === "cook" ? "cook" : "customer");

  return {
    /** AC-AUTH-02: for a valid number the answer is "sent" whether or not the number has an account. */
    async requestCode(raw: string, _app: App, ip?: string): Promise<RequestResult> {
      const phone = normalizeIndianMobile(raw);
      if (!phone) return { ok: false, reason: "invalid_number" };

      // AC-AUTH-05: a locked number gets no new codes either
      const lock = await throttle.count(`lock:${phone}`, LIMITS.lockSeconds);
      if (lock.count >= 1) return { ok: false, reason: "too_many_requests", retryAfterSec: lock.retryAfterSec };

      // a missing address shares one bucket, so the SMS-pumping guard never fails open
      const checks: [string, number, number][] = [
        [`ip:${ip ?? "unknown"}`, LIMITS.requestsPerIpPerHour, 3600],
        [`req10:${phone}`, LIMITS.requestsPer10Min, 600],
        [`reqday:${phone}`, LIMITS.requestsPerDay, 86_400],
      ];
      for (const [key, max, windowSec] of checks) {
        const r = await throttle.tryHit(key, max, windowSec);
        if (!r.allowed) return { ok: false, reason: "too_many_requests", retryAfterSec: r.retryAfterSec };
      }
      await provider.sendCode(phone);
      return { ok: true };
    },

    /**
     * AC-AUTH-03, 05, 11, 20. "Registered for a different app" is only said after the right code, so it never
     * reveals who is registered to someone who does not hold the phone.
     * Each guess is reserved in the throttle BEFORE the provider is asked, so a burst of parallel guesses
     * cannot get more than five tries.
     */
    async verifyCode(raw: string, code: string, app: App): Promise<VerifyResult> {
      const phone = normalizeIndianMobile(raw);
      if (!phone) return { ok: false, reason: "code_wrong" };

      const locked = async (): Promise<VerifyResult> => {
        const lock = await throttle.count(`lock:${phone}`, LIMITS.lockSeconds);
        return { ok: false, reason: "locked", retryAfterSec: lock.retryAfterSec };
      };
      if ((await throttle.count(`lock:${phone}`, LIMITS.lockSeconds)).count >= 1) return locked();

      const attempt = await throttle.tryHit(`fail:${phone}`, LIMITS.wrongCodesBeforeLock, LIMITS.lockSeconds);
      if (!attempt.allowed) {
        await throttle.tryHit(`lock:${phone}`, 1, LIMITS.lockSeconds);
        return locked();
      }
      const wrong = async (): Promise<VerifyResult> => {
        const { count } = await throttle.count(`fail:${phone}`, LIMITS.lockSeconds);
        if (count >= LIMITS.wrongCodesBeforeLock) await throttle.tryHit(`lock:${phone}`, 1, LIMITS.lockSeconds);
        return { ok: false, reason: "code_wrong" };
      };

      if (!/^\d{6}$/.test(code)) return wrong();
      const intended = roleFor(app);
      const r = await provider.verifyCode(phone, code, intended);
      if (!r.ok) return wrong();

      await throttle.reset(`fail:${phone}`);
      if (!(mayEnter ?? [intended]).includes(r.user.role)) return { ok: false, reason: "different_app" };
      if (!r.user.active) return { ok: false, reason: "inactive" };
      return { ok: true, user: { id: r.user.id, role: r.user.role, created: r.user.created } };
    },
  };
}

import type { Role } from "./types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * AC-AUTH-29: how long a session may sit unused before the person must sign in again. Use refreshes it.
 * Staff sessions are short because staff can reach sensitive data.
 */
export const IDLE_LIMIT_MS: Record<Role, number> = {
  customer: 30 * DAY,
  cook: 30 * DAY,
  admin: 12 * HOUR,
  dietitian: 12 * HOUR,
};

export function isSessionExpired(role: Role, lastSeenMs: number, nowMs: number): boolean {
  const limit = IDLE_LIMIT_MS[role];
  const idle = nowMs - lastSeenMs;
  // anything that is not a clear "still inside the limit" counts as expired
  return !(Number.isFinite(limit) && Number.isFinite(idle) && idle <= limit);
}

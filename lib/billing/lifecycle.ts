/**
 * Subscription states and the moves between them (spec 010 AC-SUB-02, 05, 06, 11, 20).
 * The database repeats these rules; this is the one place they are written so the phone can show the right words.
 */
export type SubStatus = "pending_payment" | "active" | "paused" | "cancelled" | "expired";

const MOVES: Record<SubStatus, readonly SubStatus[]> = {
  pending_payment: ["active", "expired", "cancelled"],
  active: ["paused", "cancelled", "expired"],
  paused: ["active", "cancelled", "expired"], // expired: a trial that ends while paused
  cancelled: [],
  expired: [],
};

export const canMove = (from: SubStatus, to: SubStatus): boolean => MOVES[from].includes(to);

/** AC-SUB-05: a household may hold only one of these at a time. */
export const isOpen = (s: SubStatus): boolean => s === "pending_payment" || s === "active" || s === "paused";

export const DEFAULT_TRIAL_DAYS = 7;
export const DEFAULT_GRACE_DAYS = 3;
/** A pending subscription with no payment for this long becomes `expired` (AC-SUB-11). */
export const PENDING_HOURS = 24;

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Adds days to a calendar date written YYYY-MM-DD. */
export const addDays = (iso: string, days: number): string => toIso(toMs(iso) + days * DAY);
export const daysBetween = (fromIso: string, toIsoDate: string): number => Math.round((toMs(toIsoDate) - toMs(fromIso)) / DAY);

/** The date the trial ends: starting on the 1st with 7 days gives the 8th. */
export function trialEndsOn(startIso: string, trialDays: number = DEFAULT_TRIAL_DAYS): string {
  if (!Number.isInteger(trialDays) || trialDays < 1) throw new Error("trial_days_invalid");
  return addDays(startIso, trialDays);
}

/** AC-SUB-06: the notice to write today, 3 days or 1 day before the trial ends; otherwise none. */
export function trialNoticeDue(todayIso: string, trialEndsIso: string): 3 | 1 | null {
  const left = daysBetween(todayIso, trialEndsIso);
  return left === 3 ? 3 : left === 1 ? 1 : null;
}

export const trialNoticeText = (days: 3 | 1): string =>
  days === 1 ? "Your free trial ends tomorrow. Choose a plan to keep your meals coming." : "Your free trial ends in 3 days. Choose a plan to keep your meals coming.";

/** AC-SUB-11: a pending subscription that has waited more than a day for its payment. */
export const pendingExpired = (createdAt: string, now: Date): boolean => now.getTime() - Date.parse(createdAt) > PENDING_HOURS * 3_600_000;

/** AC-SUB-20: after a failed renewal, service goes on for the grace days; this says how many are left (0 or less means over). */
export const graceDaysLeft = (failedOnIso: string, todayIso: string, graceDays: number = DEFAULT_GRACE_DAYS): number =>
  graceDays - daysBetween(failedOnIso, todayIso);

/** A paid plan can be renewed from this many days before its last paid day (`begin_checkout`, migration 0110). */
export const RENEW_DAYS = 3;
export const canRenew = (s: { status: SubStatus; isTrial: boolean; periodEndsOn: string | null; graceUntil: string | null }, todayIso: string): boolean =>
  s.status === "active" && !s.isTrial && (!!s.graceUntil || (!!s.periodEndsOn && daysBetween(todayIso, s.periodEndsOn) <= RENEW_DAYS));

/** The word the Subscription screen shows (AC-SUB-14). An active subscription with no payment yet and a trial date still running is "On trial". */
export function statusLabel(status: SubStatus, trialEndsIso: string | null, todayIso: string, hasPaid: boolean): string {
  if (status === "active") return trialEndsIso && !hasPaid && todayIso <= trialEndsIso ? "On trial" : "Active";
  if (status === "paused") return "Paused";
  if (status === "cancelled") return "Cancelled";
  if (status === "expired") return "Expired";
  return "Waiting for payment";
}

/** The words before the last paid day (AC-SUB-14). A plan that is over never promises another payment. */
export function periodEndWords(status: SubStatus): string {
  if (status === "expired") return "paid until";
  return status === "cancelled" ? "service until" : "next payment";
}

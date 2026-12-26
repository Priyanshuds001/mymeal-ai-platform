/**
 * What a customer may do in each subscription state (spec 010 AC-SUB-19). The database repeats the confirm and generate checks;
 * this tells the phone which buttons to offer and what to say.
 */
import type { SubStatus } from "./lifecycle";

export type Action = "view" | "pay" | "choose_plan" | "confirm_week" | "generate_plan";

export interface AccessInput {
  /** Null when the household has no subscription at all (skipped, AC-SUB-04). */
  status: SubStatus | null;
  /** The last day service is paid for (trial end or paid period end). Used for a cancelled plan that has not reached its end yet. */
  endsOn: string | null;
  today: string;
}

export function canDo(i: AccessInput, action: Action): boolean {
  if (action === "view" || action === "choose_plan") return true; // never a dead end (AC-SUB-04)
  if (action === "pay") return i.status !== "paused";
  // confirm_week and generate_plan: only while service is on. A cancelled plan keeps service to its end date.
  if (i.status === "active") return true;
  return i.status === "cancelled" && !!i.endsOn && i.today <= i.endsOn;
}

/** Home and Profile offer "Choose a plan" until the household has one (AC-SUB-04). A cancelled plan still counts to its last day. */
export const wantsPlan = (i: AccessInput): boolean =>
  i.status === null || i.status === "expired" || (i.status === "cancelled" && !(i.endsOn && i.today <= i.endsOn));

/** The newest subscription, as Home and Profile read it. Null when it could not be read, so nobody is told they have no plan by mistake. */
export function planOffer(rows: { status: SubStatus; trial_ends_on: string | null; period_ends_on: string | null }[] | null, today: string): { ended: boolean } | null {
  if (!rows) return null;
  const s = rows[0];
  const wants = wantsPlan({ status: s?.status ?? null, endsOn: s ? s.period_ends_on ?? s.trial_ends_on : null, today });
  return wants ? { ended: !!s } : null;
}

/** The plain sentence shown when an action is refused; null when it is allowed. */
export function refusal(i: AccessInput, action: Action): string | null {
  if (canDo(i, action)) return null;
  if (i.status === "paused") return "Your service is paused. Resume it to confirm a new week.";
  if (i.status === "pending_payment") return "Finish your payment to confirm a new week.";
  return "Choose a plan to confirm a new week.";
}

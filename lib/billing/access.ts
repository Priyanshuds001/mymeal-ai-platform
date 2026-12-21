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

/** The plain sentence shown when an action is refused; null when it is allowed. */
export function refusal(i: AccessInput, action: Action): string | null {
  if (canDo(i, action)) return null;
  if (i.status === "paused") return "Your service is paused. Resume it to confirm a new week.";
  if (i.status === "pending_payment") return "Finish your payment to confirm a new week.";
  return "Choose a plan to confirm a new week.";
}

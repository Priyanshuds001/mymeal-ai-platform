import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";

/** The steps of a cook application (FR-ADM-01), in order. `rejected` can be reached from any step before it. */
export const COOK_STEPS = ["submitted", "documents_checked", "background_check", "approved"] as const;
export type CookStatus = (typeof COOK_STEPS)[number] | "rejected";

export interface CookApplication {
  status: CookStatus;
  /** True once the result of the background check has been recorded. The system records it; it does not run checks. */
  backgroundRecorded: boolean;
}

export type ReviewResult =
  | { ok: true; application: CookApplication; reason?: string }
  | { ok: false; error: string };

const isStatus = (s: unknown): s is CookStatus => s === "rejected" || (COOK_STEPS as readonly unknown[]).includes(s);
const refuse = (error: string): ReviewResult => ({ ok: false, error });

/**
 * Moves a cook application one step (AC-ADM-04, 05). Steps go forward one at a time, approving needs the background
 * check recorded, rejecting needs a reason, and only a super admin can reopen a rejected application.
 * The caller writes the `cook_reviews` row and the audit row from what this returns.
 */
export function reviewCook(user: SessionUser, app: CookApplication, to: CookStatus, opts: { reason?: string; backgroundRecorded?: boolean } = {}): ReviewResult {
  if (!can(user, "review_cooks")) return refuse("You cannot review cook applications");
  if (!isStatus(app?.status) || !isStatus(to)) return refuse("That status does not exist");
  const reason = typeof opts.reason === "string" ? opts.reason.trim() : "";

  if (app.status === "rejected") {
    if (to !== "submitted") return refuse("A rejected application can only be reopened");
    if (user.adminRole !== "super_admin") return refuse("Only a super admin can reopen a rejected application");
    if (reason === "") return refuse("Give a reason for reopening");
    return { ok: true, application: { status: "submitted", backgroundRecorded: false }, reason };
  }

  if (to === "rejected") {
    if (reason === "") return refuse("Give a reason for rejecting");
    return { ok: true, application: { status: "rejected", backgroundRecorded: app.backgroundRecorded }, reason };
  }

  const from = COOK_STEPS.indexOf(app.status);
  const next = COOK_STEPS.indexOf(to);
  if (next !== from + 1) return refuse("Steps go forward one at a time");
  if (to === "background_check") {
    if (opts.backgroundRecorded !== true) return refuse("Record the background check result first");
    return { ok: true, application: { status: to, backgroundRecorded: true } };
  }
  if (to === "approved" && !app.backgroundRecorded) return refuse("The background check must be recorded before approving");
  return { ok: true, application: { status: to, backgroundRecorded: app.backgroundRecorded } };
}

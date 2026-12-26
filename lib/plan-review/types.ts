import type { Defaults, FastingDay, InputCheck, StoredMeal } from "../ai/types";
import type { Person } from "../domain/types";

export type ReviewStatus = "validated" | "pending_dietitian_review" | "confirmed" | "in_progress" | "completed" | "rejected";
export type ReviewDecision = "approved" | "rejected" | "changes_requested";

export interface PlanMeal extends StoredMeal {
  /** True once the safety core has passed this exact meal (generation or swap). */
  checked: boolean;
  /** ISO instant of that check. Compared with `ReviewPlan.healthChangedAt`: a health change after it makes the check stale. */
  checkedAt?: string;
  skip?: { reason: "skipped" | "paused" };
  /** Set when the meal was changed after the plan was confirmed, so the cook is told. */
  changedAfterConfirm?: boolean;
  /** AC-PLN-51: ISO instant the cook's visit starts, when swapping closes. Null once cooking has begun; undefined when the database did not say. */
  swapClosesAt?: string | null;
  /** Already on the table, so a later health change cannot hold it. */
  served?: boolean;
}

export interface Review {
  /** Known to staff only, like the notes: a customer gets the decision alone (AC-PLN-22). */
  reviewerId?: string;
  decision: ReviewDecision;
  notes?: string;
  /** ISO instant. */
  at: string;
  /** The plan's `lastChangeAt` as the reviewer saw it. An approval of any other version is refused. */
  reviewedChangeAt?: string | null;
}

export interface Pause {
  id: string;
  /** ISO dates, inclusive. */
  start: string;
  end: string;
}

export interface ReviewPlan {
  id: string;
  householdId: string;
  startDate: string;
  status: ReviewStatus;
  /** Needs a dietitian check before it can be confirmed (001 `requiresDietitianReview`). */
  medicalFlag: boolean;
  reasons: string[];
  meals: PlanMeal[];
  people: Person[];
  fasting: FastingDay[];
  skippedMembers: InputCheck["skipped"];
  defaults: Defaults;
  reviews: Review[];
  /** ISO instant of the last swap or portion change; an older approval is stale. */
  lastChangeAt: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  /** A confirmed week paused for the dietitian (0056): what it was, and what an approval makes it again. */
  heldFrom?: "confirmed" | "in_progress" | null;
  unsafeFlags: string[];
  /** Person id -> ISO instant their health data (allergies, conditions...) last changed. The adapter fills this from the database. */
  healthChangedAt?: Record<string, string>;
  engineVersion: string;
  promptVersion: string;
}

export interface SwapRecord {
  kind: "swap" | "portion";
  planId: string;
  day: number;
  slot: string;
  personIds: string[];
  oldName: string;
  newName: string;
  actorId: string;
  at: string;
  engineVersion: string;
  promptVersion: string;
}

export interface ConfirmRecord {
  planId: string;
  by: string;
  at: string;
}

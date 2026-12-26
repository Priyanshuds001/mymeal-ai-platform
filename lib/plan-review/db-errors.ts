/**
 * The database refuses with plain sentences (migrations 0010-0012). This turns each into the code the TypeScript rules already use,
 * so a screen shows the same words whichever side refused. A sentence not listed here becomes `save_failed`: the customer
 * never sees raw database text, and nothing here logs the message (it can name a person's data).
 */
export type DbErrorCode =
  | "after_cutoff"
  | "too_late_to_swap"
  | "already_skipped"
  | "not_skipped"
  | "service_paused"
  | "service_ended"
  | "needs_check"
  | "breaks_fast"
  | "plan_closed"
  | "waiting_for_review"
  | "plan_started"
  | "no_such_meal"
  | "no_such_plan"
  | "no_consent"
  | "no_such_option"
  | "health_changed"
  | "start_in_past"
  | "end_before_start"
  | "too_long"
  | "overlaps"
  | "no_such_pause"
  | "cannot_confirm"
  | "weeks_overlap"
  | "save_failed";

// First match wins, so the more specific sentences come first.
const TABLE: [RegExp, DbErrorCode][] = [
  [/health information changed/, "health_changed"],
  [/has nobody assigned/, "cannot_confirm"],
  [/has not given consent|nobody is assigned/, "no_consent"],
  [/after the cut-off|cannot be changed now|already under way/, "after_cutoff"],
  [/already skipped/, "already_skipped"],
  [/^this meal was not skipped by you/, "not_skipped"],
  [/^service is paused on that day/, "service_paused"],
  [/^service has ended for this home/, "service_ended"],
  [/^this meal needs a new safety check/, "needs_check"],
  [/^this dish does not fit a fast/, "breaks_fast"],
  [/plan is closed/, "plan_closed"],
  [/waiting for a review|changed after it was opened for review/, "waiting_for_review"],
  [/plan has started/, "plan_started"],
  [/^meal not found/, "no_such_meal"],
  [/^(plan not found|not your plan|not your household)/, "no_such_plan"],
  [/^(offer not found|this offer)/, "no_such_option"],
  [/^this person does not eat this meal/, "no_such_option"],
  [/cannot start in the past/, "start_in_past"],
  [/end date is before/, "end_before_start"],
  [/at most 30 days/, "too_long"],
  [/another confirmed plan covers/, "weeks_overlap"],
  [/overlaps another pause/, "overlaps"],
  [/^(pause not found|not your pause|this pause is already cancelled|the new last day)/, "no_such_pause"],
  [/no meals to confirm|not passed the safety|open safety flag|cannot be confirmed|dietitian approval|a note is needed|reviewer cannot review/, "cannot_confirm"],
];

export function mapDbError(e: unknown): DbErrorCode {
  const message = typeof e === "object" && e !== null && "message" in e ? String((e as { message: unknown }).message) : "";
  for (const [pattern, code] of TABLE) if (pattern.test(message)) return code;
  return "save_failed";
}

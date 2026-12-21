import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";

/** The complaints queue (FR-ADM-17, AC-ADM-28 to 30). Allergy and safety reports sit first with the shortest clock. */
export const COMPLAINT_TYPES = ["allergy_safety", "food_quality", "cook_behaviour", "late_or_missed", "billing", "other"] as const;
export type ComplaintType = (typeof COMPLAINT_TYPES)[number];
export type Priority = "safety" | "normal";

export interface Complaint {
  id: string;
  type: ComplaintType;
  householdId: string;
  cookId: string | null;
  /** ISO time. */
  openedAt: string;
  status: "open" | "closed";
  inSafetyLog: boolean;
  notes: string[];
}

const HOUR = 60 * 60 * 1000;

export const priorityOf = (type: ComplaintType): Priority => (type === "allergy_safety" ? "safety" : "normal");

/** When a response is due: 1 hour for allergy and safety, 24 hours for everything else (defaults in the spec). */
export function dueAt(type: ComplaintType, openedAt: string): string {
  return new Date(new Date(openedAt).getTime() + (type === "allergy_safety" ? 1 : 24) * HOUR).toISOString();
}

export const timeLeftMinutes = (due: string, now: string): number => Math.round((new Date(due).getTime() - new Date(now).getTime()) / 60000);

export interface QueueRow extends Complaint {
  priority: Priority;
  dueAt: string;
  minutesLeft: number;
  overdue: boolean;
}

/** Open complaints, safety first, then the one due soonest. */
export function queue(all: Complaint[], now: string): QueueRow[] {
  return all
    .filter((c) => c.status === "open")
    .map((c) => {
      const due = dueAt(c.type, c.openedAt);
      const minutesLeft = timeLeftMinutes(due, now);
      return { ...c, priority: priorityOf(c.type), dueAt: due, minutesLeft, overdue: minutesLeft < 0 };
    })
    .sort((a, b) => Number(b.priority === "safety") - Number(a.priority === "safety") || a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
}

export type Action =
  | { kind: "call_household" }
  | { kind: "add_to_safety_log" }
  | { kind: "suspend_cook"; reason: string }
  | { kind: "close"; note: string }
  | { kind: "refund" };

export type ActionResult =
  | { ok: true; complaint: Complaint; effect?: "show_phone" | "suspend_cook"; cookId?: string; reason?: string }
  | { ok: false; error: string };

const refuse = (error: string): ActionResult => ({ ok: false, error });

/** What an admin can do with a complaint. The caller saves the result and writes the audit row. */
export function takeAction(user: SessionUser, c: Complaint, action: Action): ActionResult {
  if (!can(user, "manage_complaints")) return refuse("You cannot work on complaints");
  if (c.status === "closed") return refuse("This complaint is closed");
  switch (action.kind) {
    case "call_household":
      return { ok: true, complaint: c, effect: "show_phone" };
    case "add_to_safety_log":
      return { ok: true, complaint: { ...c, inSafetyLog: true } };
    case "suspend_cook": {
      if (!can(user, "manage_cooks")) return refuse("You cannot suspend cooks");
      if (c.cookId === null) return refuse("This complaint has no cook");
      const reason = action.reason.trim();
      if (reason === "") return refuse("Give a reason for suspending");
      return { ok: true, complaint: c, effect: "suspend_cook", cookId: c.cookId, reason };
    }
    case "close": {
      const note = action.note.trim();
      if (note === "") return refuse("Add a note before closing");
      return { ok: true, complaint: { ...c, status: "closed", notes: [...c.notes, note] } };
    }
    case "refund":
      return refuse("Refunds are not available yet");
  }
}

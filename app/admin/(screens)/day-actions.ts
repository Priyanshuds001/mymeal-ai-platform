"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/admin/action-form";
import { plainError } from "@/lib/admin/screens/port";
import { signedIn } from "./load";

const text = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** What the database says in our own words; anything else stays general. */
const OURS = ["add a note", "give a reason", "no open ", "no plan waiting", "a note is needed", "a reviewer cannot", "the plan changed", "not allowed"];

/** The database functions check the role themselves and write the audit row. */
async function save(fn: string, args: Record<string, unknown>, done: string): Promise<ActionState> {
  const s = await signedIn();
  const { error } = await s.db.rpc(fn, args);
  if (error) {
    const known = OURS.some((m) => error.message?.startsWith(m));
    return { error: known ? error.message[0].toUpperCase() + error.message.slice(1) : plainError(error) };
  }
  revalidatePath("/admin", "layout");
  return { done };
}

export async function addToSafetyLog(_: ActionState, form: FormData): Promise<ActionState> {
  return save("log_complaint_to_safety", { p_complaint: text(form, "complaintId") }, "Added to the safety log.");
}

export async function suspendFromComplaint(_: ActionState, form: FormData): Promise<ActionState> {
  return save("suspend_cook", { p_cook: text(form, "cookId"), p_reason: text(form, "reason"), p_complaint: text(form, "complaintId") }, "Cook suspended. Their visits need a replacement.");
}

export async function closeComplaint(_: ActionState, form: FormData): Promise<ActionState> {
  return save("close_complaint", { p_complaint: text(form, "complaintId"), p_note: text(form, "note") }, "Complaint closed.");
}

export async function closeReport(_: ActionState, form: FormData): Promise<ActionState> {
  return save("close_cook_report", { p_report: text(form, "reportId"), p_note: text(form, "note") }, "Report closed.");
}

export async function decidePlan(_: ActionState, form: FormData): Promise<ActionState> {
  const out = await save("admin_review_decide", {
    p_plan: text(form, "planId"),
    p_decision: text(form, "decision"),
    p_notes: text(form, "notes") || null,
    p_seen: text(form, "seen") || null,
  }, "Saved.");
  if (out.error) return out;
  redirect("/admin/plans");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/admin/action-form";
import { clashReason, plainError, refusal, warnedAbout } from "@/lib/admin/screens/port";
import { adminClient } from "@/lib/supabase/admin";
import { signedIn } from "./load";

const text = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** What the database says in our own words; anything else stays general. */
const OURS = ["approve the", "choose ", "that cook", "that visit", "that week", "record a week", "no priced", "a new rate", "give an amount", "this account", "that PIN", "the PIN", "the sign-in", "that name", "add a note", "give a reason", "no open ", "no plan waiting", "a note is needed", "a reviewer cannot", "the plan changed", "not allowed", "no delete request", "no such cook", "no such message", "this message was"];

/** The database functions check the role themselves and write the audit row. */
async function save(fn: string, args: Record<string, unknown>, done: string): Promise<ActionState> {
  const s = await signedIn();
  const { error } = await s.db.rpc(fn, args);
  if (error) {
    const known = OURS.some((m) => error.message?.startsWith(m));
    return known ? { error: error.message[0].toUpperCase() + error.message.slice(1) } : refusal(error);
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

export async function decideLeave(_: ActionState, form: FormData): Promise<ActionState> {
  const approve = text(form, "decision") === "approve";
  return save("decide_cook_leave", { p_leave: text(form, "leaveId"), p_approve: approve }, approve ? "Leave approved." : "Leave declined.");
}

export async function coverLeave(prev: ActionState, form: FormData): Promise<ActionState> {
  return warnedAbout(await save("cover_cook_leave", { p_leave: text(form, "leaveId"), p_assignment: text(form, "assignmentId"), p_cook: text(form, "cookId"), p_reason: clashReason(prev, form) }, "Replacement saved."), form);
}

export async function setPayRate(_: ActionState, form: FormData): Promise<ActionState> {
  const rupees = Number(text(form, "rupees"));
  if (!Number.isInteger(rupees) || rupees < 1) return { error: "Enter the pay in whole rupees" };
  return save("set_cook_pay_rate", { p_amount_paise: rupees * 100, p_from: text(form, "from") }, "Rate saved.");
}

export async function recordPayout(_: ActionState, form: FormData): Promise<ActionState> {
  return save("record_week_payout", { p_cook: text(form, "cookId"), p_week: text(form, "week") }, "Recorded as processing.");
}

/** Records every cook of an ended week who has an amount and nothing recorded. The database decides each amount. */
export async function recordAllPayouts(_: ActionState, form: FormData): Promise<ActionState> {
  const week = text(form, "week");
  const s = await signedIn();
  const { data, error } = await s.db.rpc("admin_payouts", { p_week: week });
  if (error) return { error: plainError(error) };
  const ready = ((data as { rows: { cookId: string; paise: number | null; payoutId: string | null }[] }).rows).filter((r) => !r.payoutId && r.paise);
  for (const r of ready) {
    const out = await save("record_week_payout", { p_cook: r.cookId, p_week: week }, "");
    if (out.error) return out;
  }
  return { done: `Recorded ${ready.length} as processing.` };
}

export async function markPaid(_: ActionState, form: FormData): Promise<ActionState> {
  return save("mark_cook_payout_paid", { p_payout: text(form, "payoutId") }, "Marked paid.");
}

export async function decideChange(_: ActionState, form: FormData): Promise<ActionState> {
  return save("decide_change_request", { p_request: text(form, "requestId"), p_approve: text(form, "decision") === "approve", p_reason: text(form, "reason") }, "Saved. The customer has been told.");
}

/**
 * AC-ADS-09. The database turns the applicant into a cook and sets the PIN, checking the role. Name-and-PIN sign-in also needs an
 * address on the account, which only the server key can add.
 */
export async function createFromApplication(_: ActionState, form: FormData): Promise<ActionState> {
  const cookId = text(form, "cookId");
  const out = await save("promote_cook_applicant", { p_user: cookId, p_name: text(form, "name"), p_pin: text(form, "pin") }, "Account created. Give the cook the name and PIN.");
  if (out.error) return out;
  const users = adminClient().auth.admin;
  const found = await users.getUserById(cookId);
  // an address the person already has is kept
  const { error } = found.error ? found : await users.updateUserById(cookId, {
    ...(found.data.user.email ? {} : { email: `cook-${crypto.randomUUID()}@cooks.mymeal.invalid`, email_confirm: true }),
    app_metadata: { role: "cook" },
  });
  if (error) {
    console.error("cook account: the sign-in address was not added:", error.message);
    return { error: "The cook was made, but PIN sign-in is not ready. Press Create account again." };
  }
  return out;
}

export async function sendCookNote(_: ActionState, form: FormData): Promise<ActionState> {
  return save("admin_send_cook_note", { p_cook: text(form, "cookId"), p_kind: text(form, "kind") }, "Sent to their app.");
}

export async function matchAllergy(_: ActionState, form: FormData): Promise<ActionState> {
  const many = (k: string) => form.getAll(k).map(String);
  return save("admin_match_allergy", { p_allergy_id: text(form, "allergyId"), p_allergens: many("allergen"), p_ingredients: many("ingredient"), p_reason: text(form, "reason") }, "Matched.");
}

const AVATARS = "avatars:";

/** Stored photos cannot be deleted by the database, so they are removed here and then taken off the list (spec 022). */
async function removeStored(requestId: string, paths: string[]): Promise<ActionState> {
  const s = await signedIn();
  if (paths.length) {
    // a profile photo is in its own bucket, which only its owner and the server reach
    const own = paths.filter((p) => p.startsWith(AVATARS)).map((p) => p.slice(AVATARS.length));
    const cook = paths.filter((p) => !p.startsWith(AVATARS));
    if (own.length && s.me.session.adminRole !== "super_admin") return { error: "Only a super admin can remove these photos." };
    const errors = [
      cook.length ? (await s.db.storage.from("cook-files").remove(cook)).error : null,
      own.length ? (await adminClient().storage.from("avatars").remove(own)).error : null,
    ];
    if (errors.some(Boolean)) return { error: "The data was erased, but the photos were not removed. Use Remove photos to try again." };
    await s.db.rpc("admin_files_removed", { p_request: requestId });
  }
  revalidatePath("/admin", "layout");
  return { done: "Erased." };
}

export async function eraseHome(_: ActionState, form: FormData): Promise<ActionState> {
  if (!form.get("sure")) return { error: "Tick the box to confirm." };
  const s = await signedIn();
  const requestId = text(form, "requestId");
  const { data, error } = await s.db.rpc("admin_erase_home", { p_request: requestId });
  if (error) return { error: OURS.some((m) => error.message?.startsWith(m)) ? error.message[0].toUpperCase() + error.message.slice(1) : plainError(error) };
  return removeStored(requestId, (data ?? []) as string[]);
}

export async function removeErasedPhotos(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await signedIn();
  const requestId = text(form, "requestId");
  const { data, error } = await s.db.rpc("admin_data_requests");
  if (error) return { error: plainError(error) };
  const row = (data as { requestId: string; files: string[] }[]).find((r) => r.requestId === requestId);
  return removeStored(requestId, row?.files ?? []);
}

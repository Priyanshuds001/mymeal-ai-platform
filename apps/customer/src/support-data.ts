import { AI_CONSENT_VERSION } from "@core/ai/model/consent";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { CONSENT_VERSION } from "@core/onboarding/service";
import { todaysMeals } from "@core/plan-review/screen-view";
import type { Category } from "@core/support/support";
import { closePaymentPageOnServer } from "./api";
import { loadPlan } from "./plan-data";
import { supabase } from "./supabase";

export interface Ticket {
  ticketNo: number;
  category: string;
  meal: string | null;
  detail: string;
  status: "New" | "In review" | "Closed";
  openedAt: string;
}

export interface OpenRequest {
  kind: "export" | "delete";
  runAfter: string | null;
}

/** Everything the Help, Complaint and Privacy screens show, read as the signed-in customer (row-level security applies). */
export async function loadSupport() {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("signed_out");
  const plan = await loadPlan();
  const householdId = plan.ctx.householdId;
  const holderId = (await onboardingFrom(supabase)).holderId;
  const loaded = plan.ctx.loaded;
  const todayMealNames = loaded ? todaysMeals(loaded.plan, { now: plan.ctx.now(), hasConsent: loaded.hasConsent }).meals.filter((m) => !m.skipped).map((m) => `${m.slot[0].toUpperCase()}${m.slot.slice(1)} today · ${m.name}`) : [];
  if (!householdId) return { userId: u.user.id, householdId: null, holderId, todayMealNames, tickets: [] as Ticket[], photos: false, notes: true, healthData: false, aiPlanning: false, cookNote: "", requests: [] as OpenRequest[] };

  const [tickets, priv, consent, requests, people, aiAnswers, note] = await Promise.all([
    supabase.rpc("my_complaints", { p_household: householdId }),
    supabase.rpc("my_privacy", { p_household: householdId }),
    holderId ? supabase.from("consent_records").select("action").eq("profile_id", holderId).order("seq", { ascending: false }).limit(1) : Promise.resolve({ data: [], error: null }),
    supabase.from("data_requests").select("kind,run_after").eq("household_id", householdId).eq("status", "requested"),
    supabase.from("health_profiles").select("id").eq("household_id", householdId),
    supabase.from("ai_consents").select("profile_id,action,version").eq("household_id", householdId).order("seq", { ascending: false }),
    supabase.rpc("my_cook_note", { p_household: householdId }),
  ]);
  if (tickets.error || priv.error || consent.error || requests.error || people.error || aiAnswers.error || note.error) throw new Error("support_unavailable");
  const p = ((priv.data ?? []) as { meal_photos: boolean; share_notes: boolean }[])[0] ?? { meal_photos: false, share_notes: true };
  return {
    userId: u.user.id,
    householdId,
    holderId,
    todayMealNames,
    tickets: ((tickets.data ?? []) as { ticket_no: number; category: string; meal_label: string | null; detail: string; status_label: Ticket["status"]; opened_at: string }[]).map((t) => ({
      ticketNo: Number(t.ticket_no), category: t.category, meal: t.meal_label, detail: t.detail, status: t.status_label, openedAt: t.opened_at,
    })),
    photos: p.meal_photos,
    notes: p.share_notes,
    cookNote: (note.data as string | null) ?? "",
    healthData: ((consent.data ?? []) as { action: string }[])[0]?.action === "given",
    // on only when every person at home has said yes to the current wording
    aiPlanning: ((people.data ?? []) as { id: string }[]).every((person) => {
      const last = ((aiAnswers.data ?? []) as { profile_id: string; action: string; version: string }[]).find((a) => a.profile_id === person.id);
      return last?.action === "given" && last.version === AI_CONSENT_VERSION;
    }) && (people.data ?? []).length > 0,
    requests: ((requests.data ?? []) as { kind: "export" | "delete"; run_after: string | null }[]).map((r) => ({ kind: r.kind, runAfter: r.run_after })),
  };
}

export type Support = Awaited<ReturnType<typeof loadSupport>>;

type Result<T = void> = { ok: true; value: T } | { ok: false; text: string };
const FAILED = "We could not save that. Nothing was changed. Please try again.";

/** Sends a complaint. The database maps the category, decides whether it is a safety complaint, and limits how many stay open. */
export async function raiseComplaint(householdId: string, v: { category: Category; meal: string; detail: string }): Promise<Result<number>> {
  try {
    const r = await supabase.rpc("raise_complaint", { p_household: householdId, p_category: v.category, p_meal: v.meal || null, p_detail: v.detail });
    if (!r.error) return { ok: true, value: Number(r.data) };
    console.warn("raise_complaint failed", r.error.code);
    if (r.error.code === "23514") return { ok: false, text: "You already have several complaints open. We will answer those first." };
    if (r.error.code === "22023") return { ok: false, text: "Please check what you wrote and try again." };
    return { ok: false, text: "We could not send that. Nothing was sent. Please try again." };
  } catch {
    return { ok: false, text: "We could not send that. Nothing was sent. Please try again." };
  }
}

async function call(fn: string, args: Record<string, unknown>): Promise<Result<unknown>> {
  try {
    const r = await supabase.rpc(fn, args);
    if (r.error) {
      console.warn(`${fn} failed`, r.error.code);
      return { ok: false, text: FAILED };
    }
    return { ok: true, value: r.data };
  } catch {
    return { ok: false, text: FAILED };
  }
}

export const setPhotosOrNotes = (householdId: string, choice: "meal_photos" | "share_notes", on: boolean) => call("set_privacy_choice", { p_household: householdId, p_choice: choice, p_on: on });
export const saveCookNote = (householdId: string, note: string) => call("set_cook_note", { p_household: householdId, p_note: note });
export const setAiPlanning = (householdId: string, on: boolean) => call("set_household_ai_consent", { p_household: householdId, p_given: on, p_version: AI_CONSENT_VERSION });
export const requestExport = (householdId: string) => call("request_export", { p_household: householdId });
/** The file is built by the database when asked for, and nothing of it is kept (spec 022). */
export async function downloadExport(householdId: string): Promise<{ ok: true; json: string } | { ok: false; text: string }> {
  const r = await call("export_my_data", { p_household: householdId });
  return r.ok ? { ok: true, json: JSON.stringify(r.value, null, 2) } : r;
}
/** This also cancels the plan, so an open payment page is closed first. */
export async function requestDelete(householdId: string): Promise<Result<unknown>> {
  const closed = await closePaymentPageOnServer();
  return closed.ok ? call("request_delete", { p_household: householdId }) : closed;
}
export const cancelDelete = (householdId: string) => call("cancel_delete", { p_household: householdId });

/** The health-data switch is the consent kept for the account holder: a new record each time, never an edit (spec 004). */
export async function setHealthData(s: Support, on: boolean): Promise<Result> {
  if (!s.householdId || !s.holderId) return { ok: false, text: FAILED };
  try {
    const r = await supabase.from("consent_records").insert({ household_id: s.householdId, profile_id: s.holderId, action: on ? "given" : "withdrawn", version: CONSENT_VERSION, purpose: "plan_meals", recorded_by: s.userId });
    if (r.error) {
      console.warn("consent insert failed", r.error.code);
      return { ok: false, text: FAILED };
    }
    return { ok: true, value: undefined };
  } catch {
    return { ok: false, text: FAILED };
  }
}

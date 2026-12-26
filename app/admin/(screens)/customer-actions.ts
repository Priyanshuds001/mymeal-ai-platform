"use server";

import { recheckHousehold } from "@/lib/plan-review/recheck-live";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/admin/action-form";
import { plainError } from "@/lib/admin/screens/port";
import { can } from "@/lib/auth/permissions";
import { closeHomePage } from "@/lib/billing/home-page";
import { adminClient } from "@/lib/supabase/admin";
import { signedIn } from "./load";

const text = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const all = (form: FormData, k: string) => form.getAll(k).map((v) => String(v).trim()).filter(Boolean);
const list = (form: FormData, k: string) => text(form, k).split(",").map((v) => v.trim()).filter(Boolean);

/** What the database says in our own words; anything else stays general. */
const OURS = ["give ", "add at least", "no such", "no customer account", "that number", "the whatsapp number", "the account holder", "not allowed",
  "no consent", "a reason is required", "unknown allergen", "nothing to change", "people under", "healthy growth", "service cannot", "this household",
  "there is no family link", "the last", "not an email", "unknown admin role", "you cannot", "a weight under"];

const said = (error: { message?: string; code?: string }) =>
  OURS.some((m) => error.message?.startsWith(m)) ? error.message![0].toUpperCase() + error.message!.slice(1) : plainError(error);

/** The database functions check the role themselves and write the audit row. */
async function save(fn: string, args: Record<string, unknown>, done: string): Promise<ActionState> {
  const s = await signedIn();
  const { error } = await s.db.rpc(fn, args);
  if (error) return { error: said(error) };
  revalidatePath("/admin", "layout");
  return { done };
}

/**
 * A home belongs to the account of the person who signs in with its number. When nobody has that number yet the account is made
 * here, with the server key, only for a role that may add homes; the person signs in with a code sent to that number.
 */
export async function createHome(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await signedIn();
  if (!["super_admin", "operations"].includes(s.me.session.adminRole ?? "")) return { error: "Only operations or a super admin can add a home" };
  const digits = text(form, "whatsapp").replace(/\D/g, "").slice(-10);
  const phone = `+91${digits}`;
  const members = all(form, "member");
  if (!/^[6-9][0-9]{9}$/.test(digits)) return { error: "Enter the ten digit WhatsApp number" };
  if (!text(form, "name")) return { error: "Give the home a name" };
  if (!members.length) return { error: "Add at least one member" };
  const args = {
    p_phone: phone, p_name: text(form, "name"), p_flat: text(form, "flat"), p_area: text(form, "area"),
    p_rules: all(form, "rule"), p_meals: all(form, "meal"), p_members: members,
  };
  let out = await s.db.rpc("admin_create_home", args);
  if (out.error?.message?.startsWith("no customer account")) {
    const made = await adminClient().auth.admin.createUser({ phone, phone_confirm: true });
    if (made.error) {
      console.error("add a home: the account was not made:", made.error.message);
      return { error: "That number could not be given an account. It may belong to a cook or a switched-off account." };
    }
    out = await s.db.rpc("admin_create_home", args);
  }
  if (out.error) return { error: said(out.error) };
  revalidatePath("/admin", "layout");
  redirect(`/admin/customers/${out.data as string}`);
}

export async function saveHome(_: ActionState, form: FormData): Promise<ActionState> {
  const digits = text(form, "whatsapp").replace(/\D/g, "").slice(-10);
  return save("admin_save_home", {
    p_household: text(form, "householdId"), p_name: text(form, "name"), p_flat: text(form, "flat"), p_area: text(form, "area"),
    p_whatsapp: digits ? `+91${digits}` : "", p_rules: [...all(form, "rule"), ...list(form, "otherRules")], p_favourites: list(form, "favourites"),
    p_avoid: list(form, "avoid"), p_notes: text(form, "notes"), p_menu_approval: form.get("menuApproval") === "on",
  }, "Saved.");
}

export async function addMember(_: ActionState, form: FormData): Promise<ActionState> {
  return save("admin_add_member", { p_household: text(form, "householdId"), p_name: text(form, "name") }, "Added. Their health details wait for their consent.");
}

export async function removeMember(_: ActionState, form: FormData): Promise<ActionState> {
  const out = await save("admin_remove_member", { p_profile: text(form, "profileId"), p_reason: text(form, "reason") }, "Removed.");
  if (out.error) return out;
  redirect(`/admin/customers/${text(form, "householdId")}`);
}

const PAGE_OPEN = "This home's payment page could not be closed, so nothing was changed. Try again in a few minutes.";
// said before cancelling: the form is gone once the service is cancelled, and a message with it
const JUST_PAID = "This home paid a moment ago, so nothing was changed yet. To cancel anyway, press Cancel service again, then check that payment for a refund.";

/** Before a plan is cancelled its payment page is closed (AC-SUB-18). The database checks the role again; here it stops staff who may not cancel. */
async function closePage(form: FormData) {
  const s = await signedIn();
  return can(s.me.session, "view_customers") && text(form, "reason") ? closeHomePage(text(form, "householdId")) : "closed";
}

export async function changeHomeService(prev: ActionState, form: FormData): Promise<ActionState> {
  const to = text(form, "to");
  const page = to === "cancelled" ? await closePage(form) : "closed";
  if (page === "gateway_error") return { error: PAGE_OPEN };
  if (page === "payment_received" && prev.error !== JUST_PAID) return { error: JUST_PAID };
  return save("set_service", { p_household: text(form, "householdId"), p_to: to, p_reason: text(form, "reason") }, to === "paused" ? "Paused." : "Cancelled.");
}

export async function deleteHome(_: ActionState, form: FormData): Promise<ActionState> {
  const page = await closePage(form);
  if (page === "gateway_error") return { error: PAGE_OPEN };
  if (page === "payment_received") return { error: "This home paid a moment ago. Cancel its service first, check that payment for a refund, then delete the home." };
  const out = await save("delete_home", { p_household: text(form, "householdId"), p_reason: text(form, "reason") }, "Deleted.");
  if (out.error) return out;
  redirect("/admin/customers");
}

export interface MemberHealth {
  name: string;
  birthDate: string | null;
  ageYears: number | null;
  sex: string | null;
  heightCm: number | null;
  weightKg: number | null;
  activity: string | null;
  goal: string | null;
  diet: string | null;
  conditions: string[];
  typedConditions: string[];
  allergies: { allergen: string; severity: string; typed: boolean }[];
  fasting: { kind: string; date: string | null; weekday: number | null; festival: string | null; type: string }[];
}

/** AC-ADM-26, 27. Called from the page, not through an address: the values are returned to the screen and kept nowhere else. */
export async function revealMember(profileId: string, reason: string): Promise<{ health?: MemberHealth; error?: string }> {
  const s = await signedIn();
  const { data, error } = await s.db.rpc("admin_reveal_member", { p_profile: profileId, p_reason: reason });
  if (error) return { error: said(error) };
  return { health: data as MemberHealth };
}

export async function saveMember(_: ActionState, form: FormData): Promise<ActionState> {
  const number = (k: string) => (text(form, k) ? Number(text(form, k)) : null);
  const basics = {
    name: text(form, "name"), birth_date: text(form, "birthDate") || null, sex: text(form, "sex") || null, height_cm: number("heightCm"),
    weight_kg: number("weightKg"), activity: text(form, "activity") || null, goal: text(form, "goal") || null, diet: text(form, "diet") || null,
  };
  const saved = await save("admin_save_member", {
    p_profile: text(form, "profileId"), p_reason: text(form, "reason"), p_basics: basics,
    p_conditions: all(form, "condition"), p_typed_conditions: list(form, "typedConditions"),
    p_allergies: all(form, "allergy"), p_typed_allergies: list(form, "typedAllergies"),
    p_weekdays: all(form, "weekday").map(Number), p_dates: all(form, "fastDate"), p_fasting_type: text(form, "fastingType") || null,
  }, "Saved.");
  // AC-RCK-01: held meals are checked again straight after a staff edit. If this cannot run they stay held.
  if (!("error" in saved && saved.error)) {
    try {
      const { data } = await adminClient().from("health_profiles").select("household_id").eq("id", text(form, "profileId")).single();
      if (data) await recheckHousehold((data as { household_id: string }).household_id);
    } catch {}
  }
  return saved;
}

export async function makeFamilyLink(householdId: string): Promise<{ token?: string; error?: string }> {
  const s = await signedIn();
  const { data, error } = await s.db.rpc("make_family_link", { p_household: householdId });
  if (error) return { error: said(error) };
  revalidatePath("/admin", "layout");
  return { token: data as string };
}

export async function setFamilyLink(_: ActionState, form: FormData): Promise<ActionState> {
  const on = (k: string) => form.get(k) === "on";
  const intent = text(form, "intent");
  return save("set_family_link", {
    p_household: text(form, "householdId"), p_active: intent === "off" ? false : intent === "on" ? true : text(form, "active") === "1",
    p_view: on("view"), p_choose: on("choose"), p_rate: on("rate"), p_report: on("report"), p_message: on("report"), p_renew: intent === "renew",
  }, intent === "off" ? "The link is off." : "Saved.");
}

export async function inviteStaff(_: ActionState, form: FormData): Promise<ActionState> {
  return save("invite_staff", { p_email: text(form, "email"), p_admin_role: text(form, "role") }, "Invited. No email is sent yet: ask them to sign in at /admin/sign-in with this address within 7 days.");
}

export async function changeRole(_: ActionState, form: FormData): Promise<ActionState> {
  return save("change_admin_role", { p_user: text(form, "userId"), p_admin_role: text(form, "role") }, "Role changed.");
}

export async function setStaffActive(_: ActionState, form: FormData): Promise<ActionState> {
  const active = text(form, "active") === "1";
  return save("set_user_active", { p_user: text(form, "userId"), p_active: active }, active ? "Turned on." : "Turned off.");
}

/** AC-ASI-09: the database checks who may and records it; only then is the authenticator removed, with the server key. */
export async function resetAuthenticator(_: ActionState, form: FormData): Promise<ActionState> {
  const userId = text(form, "userId");
  const s = await signedIn();
  const { error } = await s.db.rpc("admin_log_mfa_reset", { p_user: userId });
  if (error) return { error: said(error) };
  const mfa = adminClient().auth.admin.mfa;
  const { data, error: listError } = await mfa.listFactors({ userId });
  if (listError) return { error: plainError(listError) };
  for (const f of data.factors) {
    const { error: removeError } = await mfa.deleteFactor({ id: f.id, userId });
    if (removeError) return { error: plainError(removeError) };
  }
  return { done: "Authenticator removed. They set up a new one at their next sign-in." };
}

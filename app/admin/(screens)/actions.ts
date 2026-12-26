"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/admin/action-form";
import { planAssignment } from "@/lib/admin/screens/plan-assign";
import { addCookAccount, loadAdminData, clashReason, plainError, refusal, warnedAbout, type AccountPort } from "@/lib/admin/screens/port";
import type { MealSlot } from "@/lib/admin/types";
import { validatePin } from "@/lib/auth/pin";
import { adminClient } from "@/lib/supabase/admin";
import { signedIn } from "./load";

/** Every action checks the role itself; the database functions check it again and write the audit row. */
const DENIED: ActionState = { error: "Your admin role cannot do that." };
const text = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const many = (form: FormData, k: string) => form.getAll(k).filter((v): v is string => typeof v === "string" && !!v.trim()).map((v) => v.trim());
const chips = (form: FormData, k: string) => [...new Set([...many(form, k), ...many(form, `${k}New`)])].slice(0, 20);

/** A save can change any admin screen, including ones the browser already holds; refresh() would keep those. */
const stale = () => revalidatePath("/admin", "layout");

async function call(fn: string, args: Record<string, unknown>, done?: string): Promise<ActionState> {
  const s = await signedIn();
  if (!s.allowed) return DENIED;
  const { error } = await s.db.rpc(fn, args);
  if (error) return refusal(error);
  stale();
  return done ? { done } : {};
}

export async function setCheck(_: ActionState, form: FormData): Promise<ActionState> {
  return call("set_cook_check", { p_cook: text(form, "cookId"), p_check: text(form, "check"), p_state: text(form, "state") });
}

export async function review(_: ActionState, form: FormData): Promise<ActionState> {
  return call("review_cook", { p_cook: text(form, "cookId"), p_to: text(form, "to"), p_reason: text(form, "reason") || null });
}

export async function assign(prev: ActionState, form: FormData): Promise<ActionState> {
  const reason = clashReason(prev, form);
  const replace = text(form, "replace");
  if (replace) return warnedAbout(await call("replace_cook", { p_assignment: replace, p_cook: text(form, "cookId"), p_from: text(form, "from") || null, p_reason: reason }, "Saved. The new cook has been asked."), form);

  const s = await signedIn();
  if (!s.allowed) return DENIED;
  const input = {
    householdId: text(form, "householdId"),
    meals: many(form, "meals") as MealSlot[],
    from: text(form, "from"),
    until: text(form, "until") || null,
    cookId: text(form, "cookId"),
    reason: reason ?? "",
  };
  const plan = planAssignment(await loadAdminData(s.read, s.today, s.today), input, s.today);
  if (!plan.ok) return warnedAbout({ error: plan.error, warnings: plan.warnings }, form);
  return warnedAbout(await call("assign_home", { p_household: input.householdId, p_items: plan.items, p_from: input.from, p_until: input.until, p_cook: input.cookId, p_reason: reason }, "Saved. The cook has been asked."), form);
}

export async function changeDay(prev: ActionState, form: FormData): Promise<ActionState> {
  return warnedAbout(await call("change_for_day", { p_assignment: text(form, "assignmentId"), p_day: text(form, "day"), p_cook: text(form, "cookId"), p_reason: clashReason(prev, form) }, "Saved for that day."), form);
}

export async function resetPin(_: ActionState, form: FormData): Promise<ActionState> {
  const pin = text(form, "pin");
  const check = validatePin(pin);
  if (!check.ok) return { error: check.reason === "format" ? "The PIN must be 4 digits" : "Choose a PIN that is not easy to guess" };
  const out = await call("reset_cook_pin", { p_user: text(form, "cookId"), p_pin: pin }, "New PIN saved:");
  return out.done ? { ...out, pin } : out;
}

export async function setActive(_: ActionState, form: FormData): Promise<ActionState> {
  return call("set_cook_active", { p_cook: text(form, "cookId"), p_active: text(form, "active") === "1" });
}

export async function stopAssignment(_: ActionState, form: FormData): Promise<ActionState> {
  return call("stop_assignment_after_today", { p_assignment: text(form, "assignmentId") }, "Stops after today. The home is back in the queue.");
}

export async function removeCook(_: ActionState, form: FormData): Promise<ActionState> {
  const replacements = Object.fromEntries(
    [...form.entries()].filter(([k, v]) => k.startsWith("replace:") && typeof v === "string" && v).map(([k, v]) => [k.slice("replace:".length), v as string]),
  );
  const out = await call("delete_cook", { p_cook: text(form, "cookId"), p_replacements: replacements });
  if (out.error) return out;
  redirect("/admin/cooks");
}

export async function saveCook(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await signedIn();
  if (!s.allowed) return DENIED;
  const { error } = await s.db
    .from("cook_profiles")
    .update({
      special_dishes: chips(form, "specialDishes"),
      area: text(form, "area").slice(0, 60) || null,
      travel_areas: text(form, "travelAreas").split(",").map((a) => a.trim()).filter(Boolean).slice(0, 10),
    })
    .eq("user_id", text(form, "cookId"));
  if (error) return { error: plainError(error) };
  stale();
  return { done: "Saved." };
}

export async function addCook(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await signedIn();
  if (!s.allowed) return DENIED;
  // creating an account is the one step row-level security cannot do for a signed-in admin
  const server = adminClient();
  const port: AccountPort = {
    async create({ name, phone }) {
      const { data, error } = await server.auth.admin.createUser({
        // the cook never sees or uses this address: it only lets the name-and-PIN sign-in make a session
        email: `cook-${crypto.randomUUID()}@cooks.mymeal.invalid`,
        email_confirm: true,
        ...(phone ? { phone } : {}),
        app_metadata: { role: "cook" },
        user_metadata: { full_name: name },
      });
      if (error || !data.user) return { error: /phone/i.test(error?.message ?? "") ? "That phone number is already used" : "That did not save. Try again." };
      return { id: data.user.id };
    },
    async makeCook(id, name) {
      const { error } = await server.from("users").update({ role: "cook", full_name: name }).eq("id", id);
      if (error) throw new Error("could not mark the account as a cook");
    },
    // as the signed-in admin, so the audit row names them
    async setPin(id, name, pin) {
      const { error } = await s.db.rpc("set_cook_pin", { p_user: id, p_name: name, p_pin: pin });
      return error ? error.message : null;
    },
    async saveProfile(id, cook) {
      const { error } = await server.from("cook_profiles").insert({
        user_id: id,
        area: cook.area.slice(0, 60) || null,
        languages: cook.languages,
        skills: cook.skills,
        special_dishes: cook.specialDishes,
      });
      if (error) throw new Error("could not save the cook's profile");
    },
    async remove(id) {
      const { error } = await server.auth.admin.deleteUser(id);
      if (error) console.error("add cook: the half-made account could not be removed:", error.message);
    },
  };
  const made = await addCookAccount(port, {
    name: text(form, "name"),
    phone: text(form, "phone"),
    pin: text(form, "pin"),
    area: text(form, "area"),
    languages: many(form, "language"),
    skills: chips(form, "skills"),
    specialDishes: chips(form, "specialDishes"),
  });
  if (!made.ok) return { error: made.error };
  stale();
  return { done: "Cook added. Give them this PIN:", pin: made.pin, cookId: made.cookId };
}

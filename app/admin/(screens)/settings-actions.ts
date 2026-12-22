"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/admin/action-form";
import { plainError } from "@/lib/admin/screens/port";
import { pinList, rupeesToPaise } from "@/lib/admin/settings";
import { KINDS } from "@/lib/billing/plans";
import { signedIn } from "./load";

const text = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const whole = (form: FormData, k: string) => (/^[0-9]{1,4}$/.test(text(form, k)) ? Number(text(form, k)) : null);

const OURS = ["give ", "no such", "only a super admin"];

/** The database functions check the role themselves and write the audit row. */
async function call(fn: string, args: Record<string, unknown>): Promise<string | null> {
  const s = await signedIn();
  const { error } = await s.db.rpc(fn, args);
  if (!error) {
    revalidatePath("/admin", "layout");
    return null;
  }
  if (error.code === "23505") return "There is already an area with that name";
  return OURS.some((m) => error.message?.startsWith(m)) ? error.message[0].toUpperCase() + error.message.slice(1) : plainError(error);
}

export async function saveSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const error = await call("admin_save_settings", {
    p_open: form.getAll("open").map(String), p_shown: form.getAll("area").map(String), p_late: whole(form, "late"), p_no_show: whole(form, "noShow"),
  });
  return error ? { error } : { done: "Saved." };
}

export async function saveArea(_: ActionState, form: FormData): Promise<ActionState> {
  const pins = pinList(text(form, "pins"));
  if (!pins) return { error: "Give pin codes of six digits, separated by commas" };
  const error = await call("admin_save_area", {
    p_id: text(form, "id") || null, p_name: text(form, "name"), p_pins: pins, p_capacity: whole(form, "capacity"), p_status: text(form, "status"),
  });
  if (error) return { error };
  redirect("/admin/settings");
}

export async function savePrices(_: ActionState, form: FormData): Promise<ActionState> {
  const prices = [];
  for (const kind of KINDS) {
    const pricePaise = rupeesToPaise(text(form, `price_${kind}`));
    if (pricePaise === undefined) return { error: "Enter each price in rupees, up to 1,00,000" };
    prices.push({ kind, pricePaise, active: form.get(`active_${kind}`) === "on" });
  }
  const error = await call("admin_save_prices", { p_prices: prices, p_trial_days: whole(form, "trialDays") });
  if (error) return { error };
  redirect("/admin/settings#plans");
}

const decimal = (form: FormData, k: string) => (/^[0-9]+(\.[0-9]{1,2})?$/.test(text(form, k)) ? Number(text(form, k)) : null);

export async function saveAiConfig(_: ActionState, form: FormData): Promise<ActionState> {
  const error = await call("admin_save_ai_config", {
    p_generation: form.get("generation") === "on", p_female: whole(form, "female"), p_male: whole(form, "male"),
    p_pace: decimal(form, "pace"), p_review: decimal(form, "review"), p_trial_days: whole(form, "trialDays"),
  });
  if (error) return { error };
  // its own call: the database writes an audit line only when the switch actually moves
  const modelError = await call("set_model_planner", { p_on: form.get("modelPlanner") === "on" });
  return modelError ? { error: modelError } : { done: "Saved." };
}

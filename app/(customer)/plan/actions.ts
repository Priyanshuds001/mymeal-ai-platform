"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withCookTold } from "@/lib/plan-review/told";
import { userClient } from "@/lib/supabase/server";
import { generateMyPlan } from "@/lib/plan-review/generate-live";
import { liveContext } from "@/lib/plan-review/live-context";
import { makePlanWords, planWords } from "@/lib/plan-review/error-words";
import type { PortionSize } from "@/lib/plan-review/swap";

/**
 * What the plan screens call (spec 006, part 2). Each action asks the rules in `lib/plan-review` and then sends the customer
 * back to a page that shows the result, or the reason in plain words. The plan and the person asking come from the server, never from the form.
 */

const words = planWords;
const text = (form: FormData, k: string): string => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};
const back = (path: string, kind: "notice" | "error", message: string): never => {
  revalidatePath("/plan");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(message)}`);
};

const NO_PLAN = "You do not have a plan yet.";

export async function confirmWeek(): Promise<void> {
  const ctx = await liveContext();
  if (!ctx.planId) back("/plan", "error", NO_PLAN);
  const r = await ctx.actions.confirm(ctx.planId!);
  if (!r.ok) back("/plan", "error", r.reasons?.length ? `Not yet: ${r.reasons.join("; ")}.` : words(r.error));
  back("/plan", "notice", "Your week is confirmed.");
}

export async function skipMeal(form: FormData): Promise<void> {
  const ctx = await liveContext();
  if (!ctx.planId) back("/plan", "error", NO_PLAN);
  const r = await ctx.actions.skip(ctx.planId!, text(form, "key"));
  if (!r.ok) back("/plan", "error", words(r.error));
  const cook = await (await userClient()).rpc("has_cook", { p_household: ctx.householdId });
  back("/plan", "notice", withCookTold("Meal skipped.", cook.data === true));
}

export async function unskipMeal(form: FormData): Promise<void> {
  const ctx = await liveContext();
  if (!ctx.planId) back("/plan", "error", NO_PLAN);
  const r = await ctx.actions.unskip(ctx.planId!, text(form, "key"));
  if (!r.ok) back("/plan", "error", words(r.error));
  const cook = await (await userClient()).rpc("has_cook", { p_household: ctx.householdId });
  back("/plan", "notice", withCookTold("Your meal is back on.", cook.data === true));
}

export async function chooseSwap(form: FormData): Promise<void> {
  const ctx = await liveContext();
  const key = text(form, "key");
  const r = await ctx.actions.chooseSwap(text(form, "offerId"));
  if (!r.ok) back(`/plan/meal/${encodeURIComponent(key)}`, "error", words(r.error));
  back("/plan", "notice", "Meal swapped.");
}

export async function setPortion(form: FormData): Promise<void> {
  const ctx = await liveContext();
  const key = text(form, "key");
  const size = text(form, "size");
  if (size !== "smaller" && size !== "normal" && size !== "larger") back(`/plan/meal/${encodeURIComponent(key)}`, "error", words("no_such_option"));
  if (!ctx.planId) back("/plan", "error", NO_PLAN);
  const r = await ctx.actions.setPortion(ctx.planId!, key, text(form, "personId"), size as PortionSize);
  if (!r.ok) back(`/plan/meal/${encodeURIComponent(key)}`, "error", words(r.error));
  back(`/plan/meal/${encodeURIComponent(key)}`, "notice", "Portion changed.");
}

export async function pauseService(form: FormData): Promise<void> {
  const ctx = await liveContext();
  if (!ctx.planId) back("/plan/pause", "error", NO_PLAN);
  const r = await ctx.actions.pause(ctx.planId!, { start: text(form, "start"), end: text(form, "end") });
  if (!r.ok) back("/plan/pause", "error", words(r.error));
  back("/plan/pause", "notice", "Service paused.");
}

export async function endPause(form: FormData): Promise<void> {
  const ctx = await liveContext();
  const end = text(form, "newEnd");
  const r = await ctx.actions.endPause(text(form, "pauseId"), end === "" ? null : end);
  if (!r.ok) back("/plan/pause", "error", words(r.error));
  back("/plan/pause", "notice", "Pause updated.");
}

export async function makePlan(): Promise<void> {
  let r;
  try {
    r = await generateMyPlan();
  } catch {
    back("/plan", "error", makePlanWords("save_failed"));
    return;
  }
  if (r.status === "rejected") back("/plan", "notice", r.message);
  if (r.status === "saved" || r.status === "exists") back("/plan", "notice", r.status === "exists" ? "Your plan is ready." : "Your plan is ready. Please look it over and confirm.");
  back("/plan", "error", makePlanWords(r.status));
}

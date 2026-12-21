"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { generateMyPlan } from "@/lib/plan-review/generate-live";
import { liveContext } from "@/lib/plan-review/live-context";
import type { PortionSize } from "@/lib/plan-review/swap";

/**
 * What the plan screens call (spec 006, part 2). Each action asks the rules in `lib/plan-review` and then sends the customer
 * back to a page that shows the result, or the reason in plain words. The plan and the person asking come from the server, never from the form.
 */

const WORDS: Record<string, string> = {
  after_cutoff: "It is too late to change this meal. Changes close at 6 pm the evening before.",
  already_skipped: "This meal is already skipped.",
  plan_closed: "This plan was closed by our team.",
  waiting_for_review: "Our team is still checking this plan, so meals cannot be swapped yet.",
  plan_started: "This plan has started. Please contact support to change it.",
  no_such_meal: "We could not find that meal.",
  no_such_plan: "We could not find that plan.",
  no_consent: "Consent to use health data is needed before this meal can change.",
  meal_skipped: "This meal is skipped.",
  no_such_option: "That choice is no longer available. Please look again.",
  option_mismatch: "That choice is no longer available. Please look again.",
  unsafe_option: "That choice is not safe for everyone eating it, so it was not used.",
  not_an_eater: "That person is not eating this meal.",
  health_changed: "Someone's health details changed, so this plan needs a fresh check before it can be confirmed.",
  save_failed: "We could not save that. Nothing was changed. Please try again.",
  bad_date: "Please give both dates.",
  end_before_start: "The last day cannot be before the first day.",
  start_in_past: "A pause cannot start in the past.",
  too_long: "A pause can last at most 30 days.",
  overlaps: "This overlaps a pause you already have.",
  no_such_pause: "We could not find that pause.",
  cannot_confirm: "This plan cannot be confirmed yet.",
};

const words = (code: string) => WORDS[code] ?? "Something went wrong. Nothing was changed.";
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
  back("/plan", "notice", "Meal skipped. Your cook has been told.");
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

const MAKE: Record<string, string> = {
  needs_input: "We need a few more details about your household first. Please finish your household steps.",
  already_running: "Your plan is already being made. Please check again in a minute.",
  engine_unavailable: "We could not make your plan just now. Please try again in a few minutes.",
  save_failed: "We could not save your plan. Nothing was changed. Please try again.",
};

export async function makePlan(): Promise<void> {
  let r;
  try {
    r = await generateMyPlan();
  } catch {
    back("/plan", "error", MAKE.save_failed);
    return;
  }
  if (r.status === "rejected") back("/plan", "notice", r.message);
  if (r.status === "saved" || r.status === "exists") back("/plan", "notice", r.status === "exists" ? "Your plan is ready." : "Your plan is ready. Please look it over and confirm.");
  back("/plan", "error", MAKE[r.status] ?? MAKE.save_failed);
}

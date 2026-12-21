"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth/current-user";
import { planContext } from "@/lib/plan-review/dev-context";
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

export async function confirmWeek(): Promise<void> {
  await requireCustomer();
  const { service, planId, actorId } = await planContext();
  const r = await service.confirm(planId, actorId);
  if (!r.ok) back("/plan", "error", r.reasons?.length ? `Not yet: ${r.reasons.join("; ")}.` : words(r.error));
  back("/plan", "notice", "Your week is confirmed.");
}

export async function skipMeal(form: FormData): Promise<void> {
  await requireCustomer();
  const { service, planId } = await planContext();
  const r = await service.skip(planId, text(form, "key"));
  if (!r.ok) back("/plan", "error", words(r.error));
  back("/plan", "notice", "Meal skipped. Your cook has been told.");
}

export async function chooseSwap(form: FormData): Promise<void> {
  await requireCustomer();
  const { service, planId, actorId } = await planContext();
  const key = text(form, "key");
  const r = await service.chooseSwap(planId, key, Number(text(form, "index")), actorId);
  if (!r.ok) back(`/plan/meal/${encodeURIComponent(key)}`, "error", words(r.error));
  back("/plan", "notice", "Meal swapped.");
}

export async function setPortion(form: FormData): Promise<void> {
  await requireCustomer();
  const { service, planId, actorId } = await planContext();
  const key = text(form, "key");
  const size = text(form, "size");
  if (size !== "smaller" && size !== "normal" && size !== "larger") back(`/plan/meal/${encodeURIComponent(key)}`, "error", words("no_such_option"));
  const r = await service.setPortion(planId, key, text(form, "personId"), size as PortionSize, actorId);
  if (!r.ok) back(`/plan/meal/${encodeURIComponent(key)}`, "error", words(r.error));
  back(`/plan/meal/${encodeURIComponent(key)}`, "notice", "Portion changed.");
}

export async function pauseService(form: FormData): Promise<void> {
  await requireCustomer();
  const { service, planId } = await planContext();
  const r = await service.pause(planId, { start: text(form, "start"), end: text(form, "end") });
  if (!r.ok) back("/plan/pause", "error", words(r.error));
  back("/plan/pause", "notice", "Service paused.");
}

export async function endPause(form: FormData): Promise<void> {
  await requireCustomer();
  const { service, planId } = await planContext();
  const end = text(form, "newEnd");
  const r = await service.endPause(planId, text(form, "pauseId"), end === "" ? null : end);
  if (!r.ok) back("/plan/pause", "error", words(r.error));
  back("/plan/pause", "notice", "Pause updated.");
}

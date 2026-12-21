import type { OnboardingContext } from "./context-from-client";
import { saveRefusal } from "./context-from-client";
import { flagsOffered } from "./conditions";
import { formLikeFrom } from "./form-like";
import { ageOf } from "./member";
import { aboutValues, dayValues, foodValues, tastesValues, type Values } from "./values";

/**
 * Opening and saving an onboarding step for the native apps (spec 012). It does what the web's `saveStep` action and step page do,
 * without cookies, redirects or `FormData`: the answers saved so far fill the step, and Next hands the rules a form and always saves.
 */
export type StepContext = Pick<OnboardingContext, "householdId" | "holderId" | "today" | "finish"> & {
  submit: Pick<OnboardingContext["submit"], "answers" | "step">;
};

export type StepNumber = 1 | 2 | 3 | 4;

export interface LoadedStep {
  values: Values;
  errors: Record<string, string>;
  /** Pregnancy and breastfeeding are offered only where the saved sex and age make sense (AC-ONB-15). */
  offerFlags: boolean;
}

export async function loadStep(ctx: StepContext, step: StepNumber): Promise<LoadedStep> {
  const h = await ctx.submit.answers(ctx.householdId);
  const holder = h?.members.find((m) => m.id === ctx.holderId && m.isAccountHolder);
  if (!h || !holder) throw new Error("onboarding_unavailable");

  const today = ctx.today();
  const consent = holder.consentGiven === true;
  const age = ageOf(holder, today);
  const offerFlags = holder.sex !== undefined && age !== null && flagsOffered(holder.sex, age).length > 0;

  const values: Values =
    step === 1 ? { ...aboutValues(holder, today), consent: consent ? ["on"] : [] }
    : step === 2 ? dayValues(h, holder)
    : step === 3 ? foodValues(holder, consent)
    : tastesValues(h);
  return { values, errors: {}, offerFlags };
}

export type StepResult = { ok: true; next: 2 | 3 | 4 | "done" } | { ok: false; errors: Record<string, string> };

export async function runStep(ctx: StepContext, step: StepNumber, values: Values): Promise<StepResult> {
  if (![1, 2, 3, 4].includes(step)) return { ok: false, errors: { form: "That step does not exist" } };
  const r = await ctx.submit.step(ctx.householdId, ctx.holderId, step, formLikeFrom(values));
  // saved either way: a ticked consent box is a decision even when another field is refused
  const saved = await ctx.finish();
  if (!saved.ok) return { ok: false, errors: { form: saveRefusal(saved) } };
  return r.ok ? { ok: true, next: r.next } : { ok: false, errors: r.errors };
}

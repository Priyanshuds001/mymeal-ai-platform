"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/onboarding/form-state";
import { onboardingContext, saveRefusal } from "@/lib/onboarding/live-context";
import { formValues } from "@/lib/onboarding/values";

/**
 * What the screens call (spec 004, part 2). Each action checks who is asking, hands the form to the rules in `lib/onboarding`,
 * and either returns the refused fields or moves on. The household always comes from the server's session, never from the form.
 */

const STEPS = [1, 2, 3, 4] as const;

export async function saveStep(step: number, _prev: FormState, form: FormData): Promise<FormState> {
  if (!STEPS.includes(step as 1 | 2 | 3 | 4)) return { values: {}, errors: { form: "That step does not exist" } };
  const { submit, householdId, holderId, finish } = await onboardingContext();
  const r = await submit.step(householdId, holderId, step as 1 | 2 | 3 | 4, form);
  // saved either way: a ticked consent box is a decision even when another field is refused
  const saved = await finish();
  if (!saved.ok) return { values: formValues(form), errors: { form: saveRefusal(saved) } };
  if (!r.ok) return { values: formValues(form), errors: r.errors };
  revalidatePath("/household");
  redirect(r.next === "done" ? "/household" : `/onboarding/${r.next}`);
}

export async function savePerson(memberId: string | undefined, _prev: FormState, form: FormData): Promise<FormState> {
  const { submit, householdId, finish } = await onboardingContext();
  const r = await submit.person(householdId, form, memberId);
  const saved = await finish();
  if (!saved.ok) return { values: formValues(form), errors: { form: saveRefusal(saved) } };
  if (!r.ok) return { values: formValues(form), errors: r.errors };
  revalidatePath("/household");
  redirect("/household");
}

const text = (form: FormData, k: string): string => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

const backToHousehold = async (finish: () => Promise<Awaited<ReturnType<Awaited<ReturnType<typeof onboardingContext>>["finish"]>>>): Promise<void> => {
  const saved = await finish();
  revalidatePath("/household");
  if (!saved.ok) redirect(`/household?error=${encodeURIComponent(saveRefusal(saved))}`);
};

export async function removePerson(form: FormData): Promise<void> {
  const { submit, householdId, finish } = await onboardingContext();
  await submit.remove(householdId, text(form, "memberId"));
  await backToHousehold(finish);
}

export async function setConsent(form: FormData): Promise<void> {
  const { submit, householdId, finish } = await onboardingContext();
  await submit.consent(householdId, text(form, "memberId"), text(form, "given") === "true");
  await backToHousehold(finish);
}

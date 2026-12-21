"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth/current-user";
import type { FormState } from "@/components/onboarding/form-state";
import { customerContext } from "@/lib/onboarding/dev-context";
import { formValues } from "@/lib/onboarding/values";

/**
 * What the screens call (spec 004, part 2). Each action checks who is asking, hands the form to the rules in `lib/onboarding`,
 * and either returns the refused fields or moves on. The household always comes from the server's session, never from the form.
 */

const STEPS = [1, 2, 3, 4] as const;

export async function saveStep(step: number, _prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  if (!STEPS.includes(step as 1 | 2 | 3 | 4)) return { values: {}, errors: { form: "That step does not exist" } };
  const { submit, householdId, holderId } = customerContext();
  const r = await submit.step(householdId, holderId, step as 1 | 2 | 3 | 4, form);
  if (!r.ok) return { values: formValues(form), errors: r.errors };
  revalidatePath("/household");
  redirect(r.next === "done" ? "/household" : `/onboarding/${r.next}`);
}

export async function savePerson(memberId: string | undefined, _prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const { submit, householdId } = customerContext();
  const r = await submit.person(householdId, form, memberId);
  if (!r.ok) return { values: formValues(form), errors: r.errors };
  revalidatePath("/household");
  redirect("/household");
}

const text = (form: FormData, k: string): string => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

export async function removePerson(form: FormData): Promise<void> {
  await requireCustomer();
  const { submit, householdId } = customerContext();
  await submit.remove(householdId, text(form, "memberId"));
  revalidatePath("/household");
}

export async function setConsent(form: FormData): Promise<void> {
  await requireCustomer();
  const { submit, householdId } = customerContext();
  await submit.consent(householdId, text(form, "memberId"), text(form, "given") === "true");
  revalidatePath("/household");
}

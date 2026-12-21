import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { AboutStep } from "@/components/onboarding/about-step";
import { DayStep } from "@/components/onboarding/day-step";
import { FoodStep } from "@/components/onboarding/food-step";
import { TastesStep } from "@/components/onboarding/tastes-step";
import type { FormState } from "@/components/onboarding/form-state";
import { flagsOffered } from "@/lib/onboarding/conditions";
import { customerContext } from "@/lib/onboarding/dev-context";
import { ageOf } from "@/lib/onboarding/member";
import { aboutValues, dayValues, foodValues, tastesValues } from "@/lib/onboarding/values";
import { saveStep } from "../../actions";

export default function Page({ params }: { params: Promise<{ step: string }> }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Step params={params} />
    </Suspense>
  );
}

async function Step({ params }: { params: Promise<{ step: string }> }) {
  await connection();
  await requireCustomer();
  const step = Number((await params).step);
  if (!Number.isInteger(step) || step < 1 || step > 4) notFound();

  const { submit, householdId, holderId, today } = customerContext();
  const h = await submit.answers(householdId);
  const holder = h?.members.find((m) => m.id === holderId && m.isAccountHolder);
  if (!h || !holder) notFound();

  const action = saveStep.bind(null, step);
  const consent = holder.consentGiven === true;
  const initial = (values: FormState["values"]): FormState => ({ values, errors: {} });

  if (step === 1) return <AboutStep action={action} initial={initial({ ...aboutValues(holder, today()), consent: consent ? ["on"] : [] })} />;
  if (step === 2) return <DayStep action={action} initial={initial(dayValues(h, holder))} />;
  if (step === 3) {
    // pregnancy and breastfeeding are offered only where the saved sex and age make sense (AC-ONB-15)
    const age = ageOf(holder, today());
    const offerFlags = holder.sex !== undefined && age !== null && flagsOffered(holder.sex, age).length > 0;
    return <FoodStep action={action} initial={initial(foodValues(holder, consent))} offerFlags={offerFlags} />;
  }
  return <TastesStep action={action} initial={initial(tastesValues(h))} />;
}

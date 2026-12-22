import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { HouseholdScreen } from "@/components/onboarding/household-screen";
import { loadPlanLimits } from "@/lib/domain/load-limits";
import { onboardingContext } from "@/lib/onboarding/live-context";
import { buildHouseholdView } from "@/lib/onboarding/household-view";
import { userClient } from "@/lib/supabase/server";
import { removePerson, setConsent } from "../actions";

type Search = Promise<{ error?: string }>;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Household searchParams={searchParams} />
    </Suspense>
  );
}

async function Household({ searchParams }: { searchParams: Search }) {
  await connection();
  const { submit, householdId, today } = await onboardingContext();
  const { error } = await searchParams;
  const h = await submit.answers(householdId);
  if (!h) notFound();
  await loadPlanLimits(await userClient());
  return (
    <>
      {error ? <p role="alert" className="mx-auto max-w-2xl px-4 pt-4 text-base text-red-800">{error}</p> : null}
      <HouseholdScreen view={buildHouseholdView(h, today())} removeAction={removePerson} consentAction={setConsent} />
    </>
  );
}

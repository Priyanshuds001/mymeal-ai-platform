import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { HouseholdScreen } from "@/components/onboarding/household-screen";
import { customerContext } from "@/lib/onboarding/dev-context";
import { buildHouseholdView } from "@/lib/onboarding/household-view";
import { removePerson, setConsent } from "../actions";

export default function Page() {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Household />
    </Suspense>
  );
}

async function Household() {
  await connection();
  await requireCustomer();
  const { submit, householdId, today } = customerContext();
  const h = await submit.answers(householdId);
  if (!h) notFound();
  return <HouseholdScreen view={buildHouseholdView(h, today())} removeAction={removePerson} consentAction={setConsent} />;
}

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PersonForm } from "@/components/onboarding/person-form";
import { onboardingContext } from "@/lib/onboarding/live-context";
import { personValues } from "@/lib/onboarding/values";
import { savePerson } from "../../actions";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const { submit, householdId, today } = await onboardingContext();
  const h = await submit.answers(householdId);
  const member = h?.members.find((m) => m.id === id && !m.isAccountHolder);
  if (!h || !member) notFound();
  return <PersonForm editing action={savePerson.bind(null, id)} initial={{ values: personValues(member, h, member.consentGiven === true, today()), errors: {} }} />;
}

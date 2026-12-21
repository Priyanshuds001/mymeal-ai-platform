import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { onboardingContext } from "@/lib/onboarding/live-context";

/** Opens the first step that is not complete, so a returning customer carries on where they stopped (AC-ONB-06). */
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Resume />
    </Suspense>
  );
}

async function Resume(): Promise<never> {
  await connection();
  const { submit, householdId } = await onboardingContext();
  const step = await submit.resume(householdId);
  redirect(step ? `/onboarding/${step}` : "/household");
}

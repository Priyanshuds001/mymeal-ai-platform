import Link from "next/link";
import { linkButtonClass } from "../onboarding/fields";

/** Shown when the household has no plan yet. A plan appears here once it has been made and checked. */
export function NoPlan() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-2xl font-bold text-neutral-900">No plan yet</h1>
      <p className="mt-2 text-base text-neutral-700">
        Your meal plan is not ready. Once your household details are complete and your plan is made, it will show here.
      </p>
      <p className="mt-4">
        <Link href="/household" className={linkButtonClass}>Go to your household</Link>
      </p>
    </main>
  );
}

import Link from "next/link";
import { buttonClass, linkButtonClass } from "../onboarding/fields";
import { Messages } from "./week-screen";

/** Shown when the household has no plan yet. A plan appears here once it has been made and checked. */
export function NoPlan({ makeAction, notice, error }: { makeAction?: (form: FormData) => void | Promise<void>; notice?: string; error?: string } = {}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Messages notice={notice} error={error} />
      <h1 className="text-2xl font-bold text-neutral-900">No plan yet</h1>
      <p className="mt-2 text-base text-neutral-700">
        Your meal plan is not ready. Once your household details are complete and your plan is made, it will show here.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {makeAction ? (
          <form action={makeAction}>
            <button type="submit" className={buttonClass}>Make my plan</button>
          </form>
        ) : null}
        <Link href="/household" className={linkButtonClass}>Go to your household</Link>
      </div>
    </main>
  );
}

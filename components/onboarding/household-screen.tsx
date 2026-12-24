import Link from "next/link";
import { BIRTH_DATE_ASK, BIRTH_DATE_WHY, type HouseholdView, type MemberRow } from "@/lib/onboarding/household-view";
import { buttonClass, linkButtonClass } from "./fields";

type RowAction = (form: FormData) => void | Promise<void>;

const BADGE: Record<MemberRow["status"], string> = {
  ready: "bg-emerald-100 text-emerald-900",
  on_hold: "bg-amber-100 text-amber-900",
  no_plan: "bg-amber-100 text-amber-900",
  needs_details: "bg-amber-100 text-amber-900",
  consent_needed: "bg-red-100 text-red-900",
};

const list = (items: string[], none: string) => (items.length ? items.join(", ") : none);

function Person({ row, removeAction, consentAction }: { row: MemberRow; removeAction: RowAction; consentAction: RowAction }) {
  const hidden = <input type="hidden" name="memberId" value={row.id} />;
  const known = row.status !== "consent_needed";
  return (
    <li className="rounded-xl border border-neutral-300 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">{row.name}{row.isAccountHolder ? " (you)" : ""}</h2>
          <p className="text-sm text-neutral-600">{[row.relationLabel, row.ageLabel].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${BADGE[row.status]}`}>{row.statusLabel}</span>
      </div>

      {row.targets ? <p className="mt-3 text-base text-neutral-900">{row.targets.kcal} kcal · {row.targets.proteinG} g protein a day</p> : null}
      {row.targetsNote ? <p className="mt-3 text-base text-neutral-900">{row.targetsNote}</p> : null}
      {row.missing ? <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">{row.missing}. Choose Edit to change it.</p> : null}

      {known ? (
        <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm">
          {row.diet ? (<><dt className="text-neutral-600">Diet</dt><dd className="text-neutral-900">{row.diet}</dd></>) : null}
          <dt className="text-neutral-600">Allergies</dt><dd className="text-neutral-900">{list(row.allergies, "None")}</dd>
          <dt className="text-neutral-600">Conditions</dt><dd className="text-neutral-900">{list(row.conditions, "None")}</dd>
          <dt className="text-neutral-600">Fasting</dt><dd className="text-neutral-900">{list(row.fasting, "Not regularly")}</dd>
          {row.status === "no_plan" ? null : (<><dt className="text-neutral-600">Eats at home</dt><dd className="text-neutral-900">{list(row.meals, "No meals chosen")}</dd></>)}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-neutral-700">We cannot plan meals for this person until you give consent.</p>
      )}
      {row.needsBirthDate ? (
        <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          <a href={`/household/${row.id}`} aria-label={`${BIRTH_DATE_ASK} for ${row.name}`} className="font-semibold underline">{BIRTH_DATE_ASK}</a>. {BIRTH_DATE_WHY}
        </p>
      ) : null}
      {row.dietitianCheck ? <p className="mt-2 text-sm text-neutral-700">A dietitian will check this plan.</p> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={row.isAccountHolder ? "/onboarding/1" : `/household/${row.id}`} className={linkButtonClass}>Edit</a>
        {row.status === "consent_needed" ? (
          <form action={consentAction}>
            {hidden}
            <input type="hidden" name="given" value="true" />
            <button type="submit" className={buttonClass}>Give consent</button>
          </form>
        ) : (
          <form action={consentAction}>
            {hidden}
            <input type="hidden" name="given" value="false" />
            <button type="submit" className={linkButtonClass}>Withdraw consent</button>
          </form>
        )}
      </div>

      {row.canRemove ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-red-800">Remove {row.name}</summary>
          <p className="mt-2 text-sm text-neutral-700">Their details are deleted. Meals already served stay in your history as a removed member.</p>
          <form action={removeAction} className="mt-2">
            {hidden}
            <button type="submit" className="inline-flex min-h-12 items-center rounded-lg bg-red-700 px-4 py-2 text-base font-semibold text-white hover:bg-red-800 focus:outline-none focus:ring-2 focus:ring-red-700 focus:ring-offset-2">
              Yes, delete {row.name}
            </button>
          </form>
        </details>
      ) : null}
    </li>
  );
}

/** The Household screen (design screens 32 and 33): everyone in the home, their status, and who may be planned (AC-ONB-19, 07, 10). */
export function HouseholdScreen({ view, removeAction, consentAction }: { view: HouseholdView; removeAction: RowAction; consentAction: RowAction }) {
  const waiting = view.rows.filter((r) => !r.isAccountHolder && r.status !== "ready" && r.status !== "no_plan").length;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <h1 className="text-2xl font-bold text-neutral-900">Your household</h1>
      <p className="mt-1 text-neutral-700">Each person gets their own plan, so we need the same details for everyone.</p>
      <ul className="mt-5 grid gap-3">
        {view.rows.map((r) => (
          <Person key={r.id} row={r} removeAction={removeAction} consentAction={consentAction} />
        ))}
      </ul>
      <div className="mt-5">
        <Link href="/household/new" className={`${linkButtonClass} w-full`}>Add a person</Link>
      </div>
      <div className="mt-6">
        {view.canCreatePlan ? (
          <a href="/plan" className={`${buttonClass} w-full`}>Create my plan</a>
        ) : (
          <>
            <button type="button" disabled className={`${buttonClass} w-full`}>Create my plan</button>
            <p className="mt-2 text-sm text-neutral-700">Finish your own details first. <Link href="/onboarding" className="font-medium underline">Continue</Link></p>
          </>
        )}
        {view.canCreatePlan && waiting > 0 ? <p className="mt-2 text-sm text-neutral-700">{waiting === 1 ? "One person is" : `${waiting} people are`} left out of the plan until their details are complete.</p> : null}
      </div>
    </main>
  );
}

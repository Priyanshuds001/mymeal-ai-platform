import Link from "next/link";
import type { MealCard } from "@/lib/plan-review/screen-view";
import { buttonClass, linkButtonClass } from "../onboarding/fields";
import { Messages } from "./week-screen";

type Action = (form: FormData) => void | Promise<void>;

export interface OptionView {
  /** What the customer sends back: the server remembers what was offered, so nothing else is trusted. */
  offerId: string;
  name: string;
  /** Per eater: name and calories. */
  perPerson: { name: string; kcal: number }[];
}

/** Change one meal: pick a checked alternative, or change a portion. When nothing safe exists the current dish stays (AC-PLN-09). */
export function MealScreen({ meal, options, optionsError, swapAction, portionAction, notice, error }: {
  meal: MealCard;
  options: OptionView[];
  /** Why no options are offered, in words; null when there are some or none were needed. */
  optionsError: string | null;
  swapAction: Action;
  portionAction: Action;
  notice?: string;
  error?: string;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Link href="/plan" className="text-base text-emerald-800 underline">Back to your week</Link>
      <h1 className="mt-2 text-2xl font-bold text-neutral-900">{meal.name}</h1>
      <p className="text-sm text-neutral-700">{meal.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")}</p>
      <Messages notice={notice} error={error} />

      <section className="mt-6" aria-labelledby="swap-h">
        <h2 id="swap-h" className="text-lg font-semibold text-neutral-900">Swap this dish</h2>
        {optionsError ? <p className="mt-2 text-base text-neutral-800">{optionsError}</p> : null}
        {!optionsError && options.length === 0 ? <p className="mt-2 text-base text-neutral-800">We could not find a safe alternative, so this dish stays.</p> : null}
        <ul className="mt-2 space-y-3">
          {options.map((o) => (
            <li key={o.offerId} className="rounded-xl border border-neutral-300 bg-white p-4">
              <h3 className="text-lg font-semibold text-neutral-900">{o.name}</h3>
              <p className="text-sm text-neutral-700">{o.perPerson.map((p) => `${p.name} ${p.kcal} kcal`).join(" · ")}</p>
              <form action={swapAction} className="mt-3">
                <input type="hidden" name="key" value={meal.key} />
                <input type="hidden" name="offerId" value={o.offerId} />
                <button type="submit" className={buttonClass} aria-label={`Use ${o.name}`}>Use this</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      {meal.canChange ? (
        <section className="mt-8" aria-labelledby="portion-h">
          <h2 id="portion-h" className="text-lg font-semibold text-neutral-900">Portion size</h2>
          {meal.eaters.map((e) => (
            <div key={e.personId} className="mt-3 rounded-xl border border-neutral-300 bg-white p-4">
              <p className="text-base font-semibold text-neutral-900">{e.name} <span className="font-normal text-neutral-700">({Math.round(e.portion * 10) / 10}×)</span></p>
              <form action={portionAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="key" value={meal.key} />
                <input type="hidden" name="personId" value={e.personId} />
                {(["smaller", "normal", "larger"] as const).map((s) => (
                  <button key={s} type="submit" name="size" value={s} className={linkButtonClass} aria-label={`${s[0].toUpperCase()}${s.slice(1)} portion for ${e.name}`}>
                    {s[0].toUpperCase()}{s.slice(1)}
                  </button>
                ))}
              </form>
            </div>
          ))}
        </section>
      ) : null}
    </main>
  );
}

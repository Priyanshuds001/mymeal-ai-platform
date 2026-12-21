import Link from "next/link";
import type { Pause } from "@/lib/plan-review/types";
import { buttonClass, linkButtonClass } from "../onboarding/fields";
import { Messages } from "./week-screen";

type Action = (form: FormData) => void | Promise<void>;

/** Pause the service for a range of days, or shorten or cancel a pause. Meals still before their 6 pm cut-off are skipped; the cook hears once. */
export function PauseScreen({ pauses, today, pauseAction, endAction, notice, error }: {
  pauses: Pause[];
  today: string;
  pauseAction: Action;
  endAction: Action;
  notice?: string;
  error?: string;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Link href="/plan" className="text-base text-emerald-800 underline">Back to your week</Link>
      <h1 className="mt-2 text-2xl font-bold text-neutral-900">Pause service</h1>
      <p className="mt-1 text-base text-neutral-800">Meals before their 6 pm cut-off are skipped. A pause can last up to 30 days.</p>
      <Messages notice={notice} error={error} />

      <form action={pauseAction} className="mt-4 rounded-xl border border-neutral-300 bg-white p-4">
        <label htmlFor="start" className="block text-sm font-semibold text-neutral-900">First day</label>
        <input id="start" name="start" type="date" min={today} required className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" />
        <label htmlFor="end" className="mt-3 block text-sm font-semibold text-neutral-900">Last day</label>
        <input id="end" name="end" type="date" min={today} required className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" />
        <button type="submit" className={`${buttonClass} mt-4`}>Pause service</button>
      </form>

      {pauses.length > 0 ? (
        <section className="mt-8" aria-labelledby="pauses-h">
          <h2 id="pauses-h" className="text-lg font-semibold text-neutral-900">Your pauses</h2>
          <ul className="mt-2 space-y-3">
            {pauses.map((p) => (
              <li key={p.id} className="rounded-xl border border-neutral-300 bg-white p-4">
                <p className="text-base font-semibold text-neutral-900">{p.start} to {p.end}</p>
                <form action={endAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="pauseId" value={p.id} />
                  <div>
                    <label htmlFor={`end-${p.id}`} className="block text-sm font-semibold text-neutral-900">New last day</label>
                    <input id={`end-${p.id}`} name="newEnd" type="date" min={p.start} max={p.end} className="mt-1 block rounded-lg border border-neutral-300 px-3 py-3 text-base" />
                  </div>
                  <button type="submit" className={linkButtonClass}>Shorten</button>
                </form>
                <form action={endAction} className="mt-2">
                  <input type="hidden" name="pauseId" value={p.id} />
                  <input type="hidden" name="newEnd" value="" />
                  <button type="submit" className={linkButtonClass}>Cancel pause</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

import Link from "next/link";
import type { MealCard, WeekView } from "@/lib/plan-review/screen-view";
import { buttonClass, linkButtonClass } from "../onboarding/fields";

type Action = (form: FormData) => void | Promise<void>;
type Bare = () => void | Promise<void>;

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const label = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

export function Messages({ notice, error }: { notice?: string; error?: string }) {
  return (
    <>
      {notice ? <p role="status" className="mt-3 rounded-lg bg-emerald-100 px-4 py-3 text-base text-emerald-900">{notice}</p> : null}
      {error ? <p role="alert" className="mt-3 rounded-lg bg-red-100 px-4 py-3 text-base text-red-900">{error}</p> : null}
    </>
  );
}

function Meal({ m, skipAction, unskipAction }: { m: MealCard; skipAction: Action; unskipAction: Action }) {
  return (
    <li className="rounded-xl border border-neutral-300 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-neutral-600">{SLOT[m.slot] ?? m.slot}</p>
          <h3 className={`text-lg font-semibold ${m.skipped ? "text-neutral-500 line-through" : "text-neutral-900"}`}>{m.name}</h3>
        </div>
        {m.skipped ? <span className="rounded-full bg-neutral-200 px-3 py-1 text-sm font-medium text-neutral-800">{m.skippedBecause === "paused" ? "Paused" : "Skipped"}</span> : null}
        {m.fasting && !m.skipped ? <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">Fasting</span> : null}
      </div>
      <p className="mt-2 text-sm text-neutral-700">
        {m.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")}
      </p>
      {m.changedAfterConfirm ? <p className="mt-1 text-sm text-neutral-700">Changed after you confirmed.</p> : null}
      {m.lockedReason && !m.skipped ? <p className="mt-2 text-sm text-neutral-700">{m.lockedReason}</p> : null}
      {m.canSkip || m.canSwap || m.canUndoSkip ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {m.canSwap ? <Link href={`/plan/meal/${encodeURIComponent(m.key)}`} className={linkButtonClass} aria-label={`Change ${m.name}`}>Change</Link> : null}
          {m.canSkip ? (
            <form action={skipAction}>
              <input type="hidden" name="key" value={m.key} />
              <button type="submit" className={linkButtonClass} aria-label={`Skip ${m.name}`}>Skip</button>
            </form>
          ) : null}
          {m.canUndoSkip ? (
            <form action={unskipAction}>
              <input type="hidden" name="key" value={m.key} />
              <button type="submit" className={linkButtonClass} aria-label={`Undo skipping ${m.name}`}>Undo skip</button>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function WeekScreen({ view, title, confirmAction, skipAction, unskipAction, notice, error }: {
  view: WeekView;
  title: string;
  confirmAction: Bare;
  skipAction: Action;
  unskipAction: Action;
  notice?: string;
  error?: string;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-2xl font-bold text-neutral-900">{title}</h1>
      <p className="mt-1 text-base text-neutral-800">{view.status}</p>
      {view.standard ? <p className="mt-1 text-sm text-neutral-600">Standard plan, not made by the AI dietitian.</p> : null}
      <Messages notice={notice} error={error} />

      {!view.confirmed ? (
        <form action={confirmAction} className="mt-4">
          <button type="submit" className={buttonClass} disabled={!view.confirm.enabled} aria-describedby={view.confirm.enabled ? undefined : "confirm-why"}>Confirm week</button>
          {!view.confirm.enabled ? <p id="confirm-why" className="mt-2 text-sm text-neutral-700">Not ready: {view.confirm.reasons.join("; ")}.</p> : null}
        </form>
      ) : null}

      <nav aria-label="Plan pages" className="mt-4 flex flex-wrap gap-2">
        <Link href="/plan" className={linkButtonClass}>Week</Link>
        <Link href="/plan/today" className={linkButtonClass}>Today</Link>
        <Link href="/plan/pause" className={linkButtonClass}>Pause</Link>
      </nav>

      {view.days.length === 0 ? <p className="mt-6 text-base text-neutral-700">No meals for this day.</p> : null}
      {view.days.map((d) => (
        <section key={d.day} className="mt-6" aria-labelledby={`day-${d.day}`}>
          <h2 id={`day-${d.day}`} className="text-lg font-semibold text-neutral-900">{label(d.date)}</h2>
          <ul className="mt-2 space-y-3">{d.meals.map((m) => <Meal key={m.key} m={m} skipAction={skipAction} unskipAction={unskipAction} />)}</ul>
        </section>
      ))}
    </main>
  );
}

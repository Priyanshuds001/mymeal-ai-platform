import { useRef, useState } from "react";
import { planWords } from "@core/plan-review/error-words";
import { planContextFrom } from "@core/plan-review/context-from-client";
import { planDbFrom } from "@core/plan-review/supabase-port";
import { buildWeekView } from "@core/plan-review/screen-view";
import { supabase } from "./supabase";

/**
 * The signed-in customer's plan, read as themselves: row-level security applies. Swap offers need the server key, so the Meal screen asks
 * the server for them (see api.ts); the context here refuses to write any.
 */
export async function loadPlan(which: "latest" | "current" = "latest", planId?: string) {
  // the stored session: asking the server who this is would add a round trip, and the database checks the token on every query anyway
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) throw new Error("signed_out");
  const ctx = await planContextFrom({ db: planDbFrom(supabase), userId: user.id, offerSwaps: async () => ({ ok: false, error: "save_failed" }), which, planId });
  const view = ctx.loaded ? buildWeekView(ctx.loaded.plan, { now: ctx.now(), hasConsent: ctx.loaded.hasConsent }) : null;
  return { ctx, view };
}

export type Loaded = Awaited<ReturnType<typeof loadPlan>>;
export type Message = { kind: "notice" | "error"; text: string };

export const NO_PLAN = "You do not have a plan yet.";

const DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
export const dayLabel = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

/**
 * Runs one change, shows what happened in plain words, then reloads. A thrown error becomes the same "nothing was changed" sentence the
 * web app uses, never a raw error.
 */
export function useRunner(reload: () => Promise<void>) {
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function run(work: () => Promise<Message>) {
    if (inFlight.current) return; // a second tap before the screen re-renders must not save twice
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await work());
    } catch {
      setMessage({ kind: "error", text: planWords("save_failed") });
    }
    inFlight.current = false;
    setBusy(false);
    await reload();
  }
  return { message, setMessage, busy, run };
}

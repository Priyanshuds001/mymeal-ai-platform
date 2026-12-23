import { onboardingFrom } from "@core/onboarding/context-from-client";
import { nextFastDate } from "@core/account/fasting";
import { fastingLine, groceryChip } from "@core/consumption/home";
import { isHeld } from "@core/plan-review/recheck";
import { recheckOnServer } from "./api";
import { loadDay } from "./consumption-data";
import { supabase } from "./supabase";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon 21" for a yyyy-mm-dd date, the way the design's Fasting strip writes it. */
function shortDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/**
 * Everything the Home board shows, read as the signed-in customer (row-level security applies; nothing is written): today's meals and
 * confirmed intake, the assigned cook, how many grocery items are ready, and each person's next fasting day. A part that cannot be read
 * is left out rather than failing the whole screen.
 */
export async function loadHome() {
  // AC-RCK-06: meals still held are checked again when Home is opened, then the day is read afresh
  const dayLoad = loadDay().then(async (d) => {
    const plan = d.base.ctx.loaded?.plan;
    if (!plan?.meals.some((m) => !m.skip && isHeld(plan, m))) return d;
    const r = await recheckOnServer();
    return r.status === "ok" && "released" in r && r.released ? loadDay() : d;
  });

  let myName: string | null = null;
  const [day, acceptR, cookR, groceryR, fasting] = await Promise.all([
    dayLoad,
    supabase.from("meal_accepts").select("meal_id"),
    supabase.rpc("my_cook"),
    dayLoad.then(async (d) => {
      const home = d.base.ctx.householdId;
      return home ? await supabase.rpc("my_grocery", { p_household: home }) : { data: [], error: null };
    }),
    (async () => {
      try {
        const ctx = await onboardingFrom(supabase);
        const h = await ctx.submit.answers(ctx.householdId);
        const today = ctx.today();
        myName = h?.members.find((m) => m.isAccountHolder)?.name ?? null;
        return (h?.members ?? []).map((m) => {
          const weekdays = (m.fasting ?? []).flatMap((r) => (r.kind === "weekday" && typeof r.weekday === "number" ? [r.weekday] : []));
          const next = nextFastDate(today, weekdays);
          return { name: m.name, next: next ? shortDay(next) : null };
        });
      } catch {
        return [];
      }
    })(),
  ]);

  const cook = ((cookR.data as { cook_name: string | null; visit_times: string | null; status: string }[] | null) ?? [])[0] ?? null;
  const items = ((groceryR.data ?? []) as { state: string }[]);
  return {
    day,
    myName: myName as string | null,
    /** AC-ACP-01: the meals this home has kept, on every device. */
    accepted: new Set(((acceptR.data ?? []) as { meal_id: string }[]).map((r) => r.meal_id)),
    cook: cook && cook.cook_name ? { name: cook.cook_name, visits: cook.visit_times } : null,
    groceryLine: groceryR.error ? null : groceryChip(items),
    /** True when the cook could not be read, so the chip does not claim no cook is assigned. */
    cookUnknown: !!cookR.error,
    fasting: fastingLine(fasting),
  };
}

export type HomeData = Awaited<ReturnType<typeof loadHome>>;

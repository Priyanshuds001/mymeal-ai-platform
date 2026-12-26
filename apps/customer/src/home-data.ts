import { onboardingFrom } from "@core/onboarding/context-from-client";
import { needsDetails } from "@core/onboarding/household-view";
import { nextFastDate } from "@core/account/fasting";
import { planOffer } from "@core/billing/access";
import { fastingLine, pantryChip } from "@core/consumption/home";
import { indiaToday } from "@core/plan-review/cutoff";
import { nextWeek, type WeekRow } from "@core/plan-review/next-week";
import { isHeld } from "@core/plan-review/recheck";
import { recheckOnServer } from "./api";
import { loadDay } from "./consumption-data";
import { readPlanRows } from "./plan-offer";
import { supabase } from "./supabase";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon 21" for a yyyy-mm-dd date, the way the design's Fasting strip writes it. */
function shortDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/**
 * Everything the Home board shows, read as the signed-in customer (row-level security applies; nothing is written): today's meals and
 * confirmed intake, the assigned cook, what the pantry is short of, and each person's next fasting day. A part that cannot be read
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
  let askDetails = false;
  const [day, acceptR, cookR, pantryR, addressR, weeksR, planR, fasting] = await Promise.all([
    dayLoad,
    supabase.from("meal_accepts").select("meal_id"),
    supabase.rpc("my_cook"),
    dayLoad.then(async (d) => {
      const home = d.base.ctx.householdId;
      return home ? await supabase.rpc("my_pantry", { p_household: home }) : { data: [], error: null };
    }),
    dayLoad.then(async (d) => {
      const home = d.base.ctx.householdId;
      return home ? await supabase.from("household_addresses").select("household_id").eq("household_id", home) : null;
    }),
    dayLoad.then(async (d) => {
      const home = d.base.ctx.householdId;
      return home ? await supabase.from("meal_plans").select("id,status,start_date,end_date").eq("household_id", home)
        .in("status", ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"]).order("end_date", { ascending: false }).limit(20) : null;
    }),
    dayLoad.then((d) => readPlanRows(d.base.ctx.householdId)),
    (async () => {
      try {
        const ctx = await onboardingFrom(supabase);
        const h = await ctx.submit.answers(ctx.householdId);
        const today = ctx.today();
        askDetails = needsDetails(h);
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
  return {
    day,
    myName: myName as string | null,
    /** AC-ONB-41: a new account that has not filled in the household steps yet. */
    askDetails: askDetails as boolean,
    /** AC-ACP-01: the meals this home has kept, on every device. */
    accepted: new Set(((acceptR.data ?? []) as { meal_id: string }[]).map((r) => r.meal_id)),
    cook: cook && cook.cook_name ? { name: cook.cook_name, visits: cook.visit_times } : null,
    pantryLine: pantryR.error ? null : pantryChip((pantryR.data ?? []) as { level: string }[]),
    /** True when the cook could not be read, so the chip does not claim no cook is assigned. */
    cookUnknown: !!cookR.error,
    /** Nobody can cook at a home with no address, and sign-up does not ask for one. False when it could not be read. */
    needsAddress: !!addressR && !addressR.error && addressR.data?.length === 0,
    /** The confirmed week is running out: what to do so that cooking goes on. */
    nextWeek: weeksR?.data ? nextWeek(weeksR.data as WeekRow[], indiaToday(new Date())) : null,
    /** AC-SUB-04: no plan has been chosen yet, or the last one ended. Null when there is a plan, or it could not be read. */
    planOffer: planOffer(planR, indiaToday(new Date())),
    fasting: fastingLine(fasting),
  };
}

export type HomeData = Awaited<ReturnType<typeof loadHome>>;

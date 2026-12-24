import { Suspense } from "react";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { WeekScreen } from "@/components/plan/week-screen";
import { liveContext } from "@/lib/plan-review/live-context";
import { NoPlan } from "@/components/plan/no-plan";
import { buildWeekView, todaysMeals } from "@/lib/plan-review/screen-view";
import { confirmWeek, skipMeal, unskipMeal } from "../actions";

type Search = Promise<{ notice?: string; error?: string }>;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}

async function Today({ searchParams }: { searchParams: Search }) {
  await connection();
  await requireCustomer();
  const { notice, error } = await searchParams;
  const ctx = await liveContext();
  if (!ctx.loaded) return <NoPlan />;
  const plan = ctx.loaded.plan;
  const c = { now: ctx.now(), hasConsent: ctx.loaded.hasConsent };
  const view = buildWeekView(plan, c);
  const today = todaysMeals(plan, c);
  return (
    <WeekScreen
      view={{ ...view, days: today.meals.length ? [{ day: 0, date: today.date, meals: today.meals }] : [] }}
      title="Today's meals"
      confirmAction={confirmWeek}
      skipAction={skipMeal}
      unskipAction={unskipMeal}
      notice={notice}
      error={error}
    />
  );
}

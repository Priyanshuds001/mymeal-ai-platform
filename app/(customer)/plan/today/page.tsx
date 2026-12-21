import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { WeekScreen } from "@/components/plan/week-screen";
import { planContext } from "@/lib/plan-review/dev-context";
import { buildWeekView, todaysMeals } from "@/lib/plan-review/screen-view";
import { confirmWeek, skipMeal } from "../actions";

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
  const ctx = await planContext();
  const plan = await ctx.port.load(ctx.planId);
  if (!plan) notFound();
  const c = { now: ctx.now(), hasConsent: ctx.hasConsent };
  const view = buildWeekView(plan, c);
  const today = todaysMeals(plan, c);
  return (
    <WeekScreen
      view={{ ...view, days: today.meals.length ? [{ day: 0, date: today.date, meals: today.meals }] : [] }}
      title="Today's meals"
      confirmAction={confirmWeek}
      skipAction={skipMeal}
      notice={notice}
      error={error}
    />
  );
}

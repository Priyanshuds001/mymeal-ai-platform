import { Suspense } from "react";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { WeekScreen } from "@/components/plan/week-screen";
import { liveContext } from "@/lib/plan-review/live-context";
import { NoPlan } from "@/components/plan/no-plan";
import { buildWeekView } from "@/lib/plan-review/screen-view";
import { confirmWeek, makePlan, skipMeal, unskipMeal } from "./actions";

type Search = Promise<{ notice?: string; error?: string }>;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Week searchParams={searchParams} />
    </Suspense>
  );
}

async function Week({ searchParams }: { searchParams: Search }) {
  await connection();
  await requireCustomer();
  const { notice, error } = await searchParams;
  const ctx = await liveContext();
  if (!ctx.loaded) return <NoPlan makeAction={makePlan} notice={notice} error={error} />;
  const view = buildWeekView(ctx.loaded.plan, { now: ctx.now(), hasConsent: ctx.loaded.hasConsent });
  return <WeekScreen view={view} title="Your week" confirmAction={confirmWeek} skipAction={skipMeal} unskipAction={unskipMeal} notice={notice} error={error} />;
}

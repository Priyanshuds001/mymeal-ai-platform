import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { MealScreen, type OptionView } from "@/components/plan/meal-screen";
import { liveContext } from "@/lib/plan-review/live-context";
import { NoPlan } from "@/components/plan/no-plan";
import { buildWeekView } from "@/lib/plan-review/screen-view";
import { swapOffers } from "@/lib/plan-review/swap-offers";
import { chooseSwap, setPortion } from "../../actions";

type Search = Promise<{ notice?: string; error?: string }>;

export default function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Meal params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Meal({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Search }) {
  await connection();
  await requireCustomer();
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  const { notice, error } = await searchParams;
  const ctx = await liveContext();
  if (!ctx.loaded || !ctx.planId) return <NoPlan />;
  const plan = ctx.loaded.plan;
  const card = buildWeekView(plan, { now: ctx.now(), hasConsent: ctx.loaded.hasConsent }).days.flatMap((d) => d.meals).find((m) => m.key === key);
  if (!card) notFound();

  const r = await swapOffers(ctx, key);
  const options: OptionView[] = r.ok ? r.options : [];
  const optionsError = r.ok ? null : r.message;
  return <MealScreen meal={card} options={options} optionsError={optionsError} swapAction={chooseSwap} portionAction={setPortion} notice={notice} error={error} />;
}

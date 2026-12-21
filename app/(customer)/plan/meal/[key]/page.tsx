import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { MealScreen, type OptionView } from "@/components/plan/meal-screen";
import { planContext } from "@/lib/plan-review/dev-context";
import { buildWeekView } from "@/lib/plan-review/screen-view";
import { chooseSwap, setPortion } from "../../actions";

type Search = Promise<{ notice?: string; error?: string }>;

const WHY: Record<string, string> = {
  after_cutoff: "It is too late to change this meal. Changes close at 6 pm the evening before.",
  waiting_for_review: "Our team is still checking this plan, so meals cannot be swapped yet.",
  plan_closed: "This plan was closed by our team.",
  plan_started: "This plan has started. Please contact support to change it.",
  no_consent: "Consent to use health data is needed before this meal can change.",
  meal_skipped: "This meal is skipped.",
};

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
  const ctx = await planContext();
  const plan = await ctx.port.load(ctx.planId);
  if (!plan) notFound();
  const card = buildWeekView(plan, { now: ctx.now(), hasConsent: ctx.hasConsent }).days.flatMap((d) => d.meals).find((m) => m.key === key);
  if (!card) notFound();

  let options: OptionView[] = [];
  let optionsError: string | null = null;
  const r = await ctx.service.swapOptions(ctx.planId, key);
  if (r.ok) {
    const names = new Map(plan.people.map((p) => [p.id, p.name]));
    options = r.options.map((o, index) => ({
      index,
      name: o.meal.name,
      perPerson: o.meal.personIds.map((id) => ({ name: names.get(id) ?? id, kcal: Math.round(o.meal.nutritionPerPerson[id].kcal) })),
    }));
  } else {
    optionsError = WHY[r.error] ?? "Swaps are not available for this meal right now.";
  }
  return <MealScreen meal={card} options={options} optionsError={optionsError} swapAction={chooseSwap} portionAction={setPortion} notice={notice} error={error} />;
}

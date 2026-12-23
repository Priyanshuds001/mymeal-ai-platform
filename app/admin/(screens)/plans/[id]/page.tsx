import { reviewerMedicines } from "@/lib/domain/medicines";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlanReviewScreen } from "@/components/admin/day-screens";
import { recommend, type ReviewPerson } from "@/lib/admin/recommend";
import { allowedPages } from "@/lib/admin/screens/day";
import { capital, columnDay, dayMonth } from "@/lib/admin/screens/format";
import { ageOf } from "@/lib/onboarding/member";
import { decidePlan } from "../../day-actions";
import { Frame, NoAccess, signedIn } from "../../load";

export const metadata: Metadata = { title: "Review a plan · Admin" };
const ACTIVE = "/admin/plans";
type Params = Promise<{ id: string }>;

export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen params={params} />
    </Suspense>
  );
}

interface Detail {
  planId: string; code: string; startDate: string; endDate: string; changedAt: string | null; reasons: string[];
  people: { name: string; diet: string | null; born: string | null; ageYears: number | null; conditions: string[]; medicines: string[]; pregnant: boolean; breastfeeding: boolean; allergies: string[]; body?: ReviewPerson["body"] }[];
  meals: { date: string; meal: string; dish: string | null; lines: { name: string; grams: number }[]; eaters: { name: string; portion: number; kcal: number; protein?: number }[] }[];
  flags: { rule: string; outcome: string; ingredient: string | null }[];
}

async function Screen({ params }: { params: Params }) {
  await connection();
  const { id } = await params;
  const s = await signedIn();
  if (!allowedPages(s.me.session).includes(ACTIVE)) return <NoAccess active={ACTIVE} />;
  const { data, error } = await s.db.rpc("admin_review_plan", { p_plan: id });
  if (error || !data) {
    return (
      <Frame active={ACTIVE}>
        <main style={{ flex: "999 1 560px", padding: 32 }}>This plan is not waiting for review. <Link href={ACTIVE}>Back to flagged plans</Link></main>
      </Frame>
    );
  }
  const d = data as Detail;
  // row-level security returns these to reviewers only (spec 020 AC-MOD-10)
  const notes = await s.db.from("plan_ai_notes").select("note").eq("plan_id", id).order("id");
  const age = (born: string | null, ageYears: number | null) => {
    const years = ageOf({ birthDate: born ?? undefined, ageYears: ageYears ?? undefined }, s.today);
    return years === null ? "–" : `${years} years`;
  };
  const listed = (v: string[]) => v.join(", ") || "None";
  return (
    <Frame active={ACTIVE}>
      <PlanReviewScreen
        decide={decidePlan}
        plan={{
          planId: d.planId,
          title: `Review plan for #${d.code}`,
          sub: `${dayMonth(d.startDate)} to ${dayMonth(d.endDate)}`,
          changedAt: d.changedAt ?? "",
          reasons: d.reasons,
          recommendation: recommend(
            d.people.map((p) => ({ ...p, ageYears: ageOf({ birthDate: p.born ?? undefined, ageYears: p.ageYears ?? undefined }, s.today) })),
            d.meals,
            d.flags.filter((f) => f.outcome === "blocked").map((f) => f.ingredient),
          ),
          aiNotes: ((notes.data ?? []) as { note: string }[]).map((n) => n.note),
          people: d.people.map((p) => ({
            name: p.name,
            lines: [
              { label: "Age", value: age(p.born, p.ageYears) },
              { label: "Diet", value: p.diet ? capital(p.diet.replace("_", " ")) : "–" },
              { label: "Conditions", value: listed([...p.conditions, ...(p.pregnant ? ["pregnant"] : []), ...(p.breastfeeding ? ["breastfeeding"] : [])]) },
              { label: "Allergies", value: listed(p.allergies) },
              { label: "Medicines", value: reviewerMedicines(p.medicines) },
            ],
          })),
          meals: d.meals.map((m, i) => ({ key: `${m.date}-${m.meal}-${i}`, day: columnDay(m.date), meal: capital(m.meal), dish: m.dish ?? "–",
            amounts: m.lines.map((l) => `${l.name} ${l.grams} g`).join(", ") || "–",
            servings: m.eaters.map((e) => `${e.name}: ${Math.round(e.portion * 100) / 100} servings (${e.kcal} kcal)`).join(", ") || "–",
          })),
          flags: d.flags.map((f) => `${f.rule}: ${f.outcome}${f.ingredient ? `, ${f.ingredient}` : ""}`),
        }}
      />
    </Frame>
  );
}

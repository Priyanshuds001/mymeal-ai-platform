import { Suspense } from "react";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { PauseScreen } from "@/components/plan/pause-screen";
import { liveContext } from "@/lib/plan-review/live-context";
import { NoPlan } from "@/components/plan/no-plan";
import { indiaToday } from "@/lib/plan-review/cutoff";
import { endPause, pauseService } from "../actions";

type Search = Promise<{ notice?: string; error?: string }>;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-6 text-neutral-600">Loading…</p>}>
      <Pause searchParams={searchParams} />
    </Suspense>
  );
}

async function Pause({ searchParams }: { searchParams: Search }) {
  await connection();
  await requireCustomer();
  const { notice, error } = await searchParams;
  const ctx = await liveContext();
  if (!ctx.householdId) return <NoPlan />;
  return <PauseScreen pauses={ctx.pauses} today={indiaToday(ctx.now())} pauseAction={pauseService} endAction={endPause} notice={notice} error={error} />;
}

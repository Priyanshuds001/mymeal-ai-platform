import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AssignPage } from "@/components/admin/assign-screen";
import { dayMonth } from "@/lib/admin/screens/format";
import { assignmentsView, assignView } from "@/lib/admin/screens/views";
import { assign } from "../actions";
import { adminData, Frame, NoAccess, one, type Query } from "../load";

export const metadata: Metadata = { title: "Assign a cook · Admin" };
const ACTIVE = "/admin/assign";

export default function Page({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ searchParams }: { searchParams: Query }) {
  await connection();
  const q = await searchParams;
  const { data, today } = await adminData();
  if (!data) return <NoAccess active={ACTIVE} />;

  const empty = assignmentsView(data, today, { tab: "empty", q: "" }).rows;
  // with no home named, start with one that is waiting for a cook
  const homeId = one(q.home) || empty[0]?.householdId || data.homes[0]?.id || "";
  const filters = { area: one(q.area) === "1", skill: one(q.skill) === "1", free: one(q.free) === "1", fewest: one(q.fewest) === "1" };
  const found = assignView(data, homeId, today, filters);
  // the meals open soonest are assigned together, from the day they are open
  const waiting = empty.filter((r) => r.householdId === homeId);
  const from = found ? waiting.map((r) => r.openFrom ?? found.home.from).sort()[0] : undefined;
  const view = found && from ? { ...found, home: { ...found.home, from, starts: from === found.home.from ? found.home.starts : dayMonth(from) } } : found;
  const current = data.assignments.find((a) => a.id === one(q.replace) && a.householdId === homeId && a.cookId);

  return (
    <Frame active={ACTIVE}>
      {view ? (
        <AssignPage
          view={view}
          homes={data.homes.map((h) => ({ id: h.id, label: h.name }))}
          filters={filters}
          replace={current ? { assignmentId: current.id, cook: data.cooks.find((c) => c.id === current.cookId)?.name ?? "the cook", from: today } : null}
          emptyMeals={waiting.filter((r) => (r.openFrom ?? found?.home.from) === from).map((r) => r.slot)}
          assign={assign}
        />
      ) : (
        <main style={{ flex: "999 1 560px", padding: 32 }}>No home is waiting for a cook yet.</main>
      )}
    </Frame>
  );
}

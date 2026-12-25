import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AssignDialog } from "@/components/admin/assign-dialog";
import { ScheduleScreen } from "@/components/admin/schedule-screen";
import { loadPlanned } from "@/lib/admin/screens/port";
import { MEAL_ORDER } from "@/lib/admin/screens/data";
import { addDays, indiaDate, weekStartOf } from "@/lib/admin/screens/format";
import { mealPanel, scheduleView } from "@/lib/admin/screens/views";
import { BOOKED, type MealSlot } from "@/lib/admin/types";
import { assign, changeDay } from "../actions";
import { adminData, Frame, isDate, NoAccess, one, type Query } from "../load";

export const metadata: Metadata = { title: "Schedule · Admin" };
const ACTIVE = "/admin/schedule";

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
  const asked = one(q.week);
  const weekStart = weekStartOf(isDate(asked) ? asked : indiaDate(new Date().toISOString()));
  const { data: loaded, today, read } = await adminData({ from: weekStart, to: addDays(weekStart, 6) });
  if (!loaded) return <NoAccess active={ACTIVE} />;
  // only a past day can be shown as missed
  const past = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => d < today);
  const data = { ...loaded, planned: await loadPlanned(read, past) };

  const meal = MEAL_ORDER.find((m) => m === one(q.meal)) as MealSlot | undefined;
  const day = isDate(one(q.day)) ? one(q.day) : "";
  const view = scheduleView(data, weekStart, today);
  const dialog = one(q.assign) === "1" && data.homes.length ? (
    <AssignDialog
      today={today}
      closeHref={`/admin/schedule?week=${weekStart}`}
      initial={{ homeId: one(q.home), meal, from: day }}
      assign={assign}
      homes={data.homes.map((h) => ({ id: h.id, label: `#${h.code} ${h.name}`, meals: h.meals, from: h.startDate && h.startDate > today ? h.startDate : today }))}
      cooks={data.cooks
        .filter((c) => c.status === "approved" && c.active && !c.suspended && !c.removed)
        .map((c) => ({ id: c.id, name: c.name, busy: data.assignments.filter((a) => a.cookId === c.id && BOOKED.includes(a.status)).map((a) => ({ ...a.window, until: a.endDate })) }))}
    />
  ) : null;

  return (
    <Frame active={ACTIVE}>
      <ScheduleScreen view={view} panel={!dialog && meal && day ? mealPanel(data, one(q.home), meal, day, today) : null} changeDay={changeDay} dialog={dialog} />
    </Frame>
  );
}

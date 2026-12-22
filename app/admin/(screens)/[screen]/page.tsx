import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ComplaintsScreen, OverviewScreen, PlansScreen, SafetyScreen, TodayScreen, type Need } from "@/components/admin/day-screens";
import { buildBoard } from "@/lib/admin/board";
import type { Complaint } from "@/lib/admin/complaints";
import { isLiveOn } from "@/lib/admin/overlap";
import { allowedPages, complaintRows, todayVisits, visitLabel } from "@/lib/admin/screens/day";
import { capital, columnDay, dayMonth, indiaDate, indiaTime, visitTime } from "@/lib/admin/screens/format";
import { loadAdminData } from "@/lib/admin/screens/port";
import { addToSafetyLog, closeComplaint, closeReport, suspendFromComplaint } from "../day-actions";
import { Frame, NoAccess, one, signedIn, type Query } from "../load";

const TITLES: Record<string, string> = { overview: "Overview", today: "Operations today", complaints: "Complaints", safety: "Safety log", plans: "AI monitoring" };
type Params = Promise<{ screen: string }>;
type Session = Awaited<ReturnType<typeof signedIn>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: `${TITLES[(await params).screen] ?? "Page"} · Admin` };
}

export default function Page({ params, searchParams }: { params: Params; searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ params, searchParams }: { params: Params; searchParams: Query }) {
  await connection();
  const [{ screen }, q] = [await params, await searchParams];
  if (!(screen in TITLES)) notFound();
  const active = `/admin/${screen}`;
  const s = await signedIn();
  if (!allowedPages(s.me.session).includes(active)) return <NoAccess active={active} />;
  const body =
    screen === "complaints" ? await complaints(s, one(q.tab) === "safety" ? "safety" : "open", one(q.id))
    : screen === "safety" ? await safety(s, one(q.days) === "30" ? 30 : one(q.days) === "7" ? 7 : 1)
    : screen === "plans" ? await plans(s)
    : await day(s, screen);
  return <Frame active={active}>{body}</Frame>;
}

async function read<T>(s: Session, fn: string): Promise<T> {
  const { data, error } = await s.db.rpc(fn);
  if (error) throw new Error(`Could not read ${fn}`);
  return data as T;
}

type QueueComplaint = Complaint & { code: string; home: string; area: string | null; cook: string | null; detail: string | null; phone: string | null; fromCook: boolean | null };
interface AdminQueue {
  complaints: QueueComplaint[];
  reports: { id: string; no: number; cook: string | null; phone: string | null; code: string | null; topic: string; detail: string; createdAt: string }[];
  changeRequests: { id: string; householdId: string; code: string }[];
  plansWaiting: { planId: string; householdId: string; code: string }[];
}

const TYPES: Record<string, string> = { allergy_safety: "Allergy concern", food_quality: "Quality", cook_behaviour: "Cook behaviour", late_or_missed: "Late or missed", billing: "Billing", other: "Other" };
const ref = (id: string) => `#C-${id.slice(0, 4).toUpperCase()}`;
const when = (iso: string) => `${dayMonth(indiaDate(iso))}, ${indiaTime(iso)}`;

/** Overview and Operations today are the same figures laid out two ways. */
async function day(s: Session, screen: string) {
  const now = new Date();
  const minutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  const [data, q] = await Promise.all([loadAdminData(s.read, s.today, s.today), read<AdminQueue>(s, "admin_queue")]);
  const homeName = (id: string) => {
    const h = data.homes.find((x) => x.id === id);
    return h ? `#${h.code}${h.area ? ` · ${h.area}` : ""}` : "Home";
  };
  const cookName = (id: string | null) => data.cooks.find((c) => c.id === id)?.name ?? "No cook";
  const allergies = q.complaints.filter((c) => c.type === "allergy_safety");
  const board = buildBoard({
    today: s.today,
    nowMinutes: minutes,
    refreshedAt: now.toISOString(),
    visits: todayVisits(data, s.today),
    openAssignments: data.homes
      .filter((h) => h.meals.length && !data.assignments.some((a) => a.householdId === h.id && (isLiveOn(a, s.today) || a.startDate > s.today) && a.cookId))
      .map((h) => ({ householdId: h.id })),
    changeRequests: q.changeRequests,
    plansWaiting: q.plansWaiting,
    alerts: [],
  });
  const total = board.visits.length;
  const { counts } = board;
  const percent = total ? Math.round((counts.logged * 100) / total) : 0;
  const mayReview = allowedPages(s.me.session).includes("/admin/plans");
  const needs: Need[] = [
    { count: allergies.length, title: "Allergy reports", sub: allergies[0] ? `#${allergies[0].code}, reported ${when(allergies[0].openedAt)}` : "", href: "/admin/complaints?tab=safety", action: "Open report", urgent: true },
    { count: board.openAssignments.length, title: "Homes waiting for a cook", sub: "No cook booked yet", href: "/admin/assignments?tab=empty", action: "Assign cook", urgent: true },
    { count: board.visitsWithoutCook.length, title: "Visits without a cook", sub: "Today", href: "/admin/schedule", action: "Replace cooks" },
    { count: board.changeRequests.length, title: "Cook change requests", sub: "Customers asked, you decide", href: "", action: "Review change requests" },
    { count: board.plansWaiting.length, title: "AI plans flagged for extra checks", sub: "Waiting for a review", href: mayReview ? "/admin/plans" : "", action: "Review plans" },
  ];
  const onShift = board.cooksOnShift.length;
  const approved = data.cooks.filter((c) => c.status === "approved" && c.active && !c.removed).length;

  if (screen === "overview") {
    const o = await read<{ activeHomes: number; rating: number | null; ratings: number }>(s, "admin_overview");
    return (
      <OverviewScreen
        dateLine={`${columnDay(s.today).split(" ")[0]} ${dayMonth(s.today)}`}
        stats={[
          { label: "Active households", value: o.activeHomes, sub: "with an active plan" },
          { label: "Cooks on shift", value: onShift, sub: `of ${approved} approved` },
          { label: "Meals served today", value: `${counts.logged} of ${total}`, sub: total ? `${percent}% logged` : "no visits today" },
          { label: "Average cook rating", value: o.rating ?? "–", sub: `${o.ratings} ratings` },
          { label: "Open complaints", value: q.complaints.length, sub: `${allergies.length} allergy reports`, tone: q.complaints.length ? "#C4281F" : undefined },
        ]}
        needs={needs}
        glance={[{ label: "Logged", count: counts.logged }, { label: "Upcoming or due", count: counts.upcoming }, { label: "Late", count: counts.late }, { label: "No show", count: counts.noShow }]}
      />
    );
  }
  return (
    <TodayScreen
      stats={[
        { label: "Visits today", value: total, sub: columnDay(s.today) },
        { label: "Logged", value: counts.logged, sub: total ? `${percent}% done` : "no visits today", tone: "#4C8A0E" },
        { label: "Late or at risk", value: counts.late + counts.noShow, sub: "needs a call", tone: "#A35E00" },
        { label: "Open assignments", value: board.openAssignments.length, sub: "homes with no cook", tone: "#C4281F" },
        { label: "Cooks on shift", value: onShift, sub: `of ${approved} approved` },
      ]}
      visits={board.visits.map((v) => ({
        id: v.id,
        time: visitTime(v.start),
        home: homeName(v.householdId),
        cook: cookName(v.cookId),
        status: visitLabel(v.status, v.start, minutes),
        tone: v.status === "logged" ? "green" : v.status === "no_show" ? "red" : v.status === "late" ? "amber" : "grey",
      }))}
      needs={needs}
      alerts={[
        ...allergies.map((c) => ({ id: c.id, time: indiaTime(c.openedAt), message: `Allergy report for #${c.code}` })),
        ...q.reports.map((r) => ({ id: r.id, time: indiaTime(r.createdAt), message: `${r.cook ?? "A cook"} sent a ${r.topic} report${r.code ? ` for #${r.code}` : ""}` })),
      ]}
    />
  );
}

async function complaints(s: Session, tab: "open" | "safety", selected: string) {
  const q = await read<AdminQueue>(s, "admin_queue");
  const all = complaintRows(q.complaints, new Date().toISOString());
  const rows = tab === "safety" ? all.filter((c) => c.priority === "safety") : all;
  const c = rows.find((r) => r.id === selected) ?? rows[0];
  const maySuspend = allowedPages(s.me.session).includes("/admin/today");
  return (
    <ComplaintsScreen
      tab={tab}
      open={all.length}
      safety={all.filter((r) => r.priority === "safety").length}
      rows={rows.map((r) => ({ id: r.id, ref: ref(r.id), type: TYPES[r.type], home: `#${r.code}`, issue: r.detail?.slice(0, 40) || TYPES[r.type], priority: r.priority === "safety" ? "Safety" : "Normal", sla: r.sla }))}
      detail={c ? {
        id: c.id,
        heading: `${ref(c.id)} · opened ${when(c.openedAt)}`,
        title: TYPES[c.type],
        safety: c.priority === "safety",
        lines: [
          { label: "Household", value: `#${c.code} ${c.home}${c.area ? `, ${c.area}` : ""}` },
          { label: "Cook", value: c.cook ?? "–" },
          { label: "Reported by", value: c.fromCook ? "Cook" : "Customer or staff" },
        ],
        detail: c.detail ?? "",
        phone: c.phone ?? "",
        cookId: maySuspend ? c.cookId : null,
        inSafetyLog: c.inSafetyLog,
      } : null}
      reports={q.reports.map((r) => ({ id: r.id, heading: `Report ${r.no} · ${capital(r.topic)} · ${when(r.createdAt)}`, cook: r.cook ?? "Cook", phone: r.phone ?? "", home: r.code ? `#${r.code}` : "", detail: r.detail }))}
      act={{ safetyLog: addToSafetyLog, suspend: suspendFromComplaint, close: closeComplaint, closeReport }}
    />
  );
}

interface SafetyData {
  blocks: { id: string; at: string; rule: string; outcome: string; ingredient: string | null; code: string | null }[];
  complaints: { id: string; at: string; code: string; type: string; open: boolean }[];
  cooksFlagged: number;
  views: { id: string; at: string; who: string | null; role: string | null; reason: string | null; code: string | null }[] | null;
}

async function safety(s: Session, days: 1 | 7 | 30) {
  const d = await read<SafetyData>(s, "admin_safety");
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  const blocks = d.blocks.filter((b) => (days === 1 ? indiaDate(b.at) === s.today : new Date(b.at).getTime() >= since));
  return (
    <SafetyScreen
      days={days}
      stats={[
        { label: "Plans blocked today", value: d.blocks.filter((b) => b.outcome === "blocked" && indiaDate(b.at) === s.today).length, sub: "by the rule engine" },
        { label: "Allergy reports", value: d.complaints.filter((c) => c.type === "allergy_safety" && c.open).length, sub: "open", tone: "#C4281F" },
        { label: "Health-data views", value: d.views?.length ?? "–", sub: d.views ? "last 30 days, all logged" : "super admin only" },
        { label: "Cooks flagged", value: d.cooksFlagged, sub: "suspended for review", tone: "#A35E00" },
      ]}
      blocks={blocks.map((b) => ({ id: b.id, time: days === 1 ? indiaTime(b.at) : when(b.at), rule: b.rule, home: b.code ? `#${b.code}` : "–", what: b.ingredient ?? "The plan", blocked: b.outcome === "blocked" }))}
      views={d.views && d.views.map((v) => ({ id: v.id, time: when(v.at), who: v.who ?? "–", role: capital((v.role ?? "–").replace("_", " ")), home: v.code ? `#${v.code}` : "–", reason: v.reason ?? "–" }))}
    />
  );
}

async function plans(s: Session) {
  const list = await read<{ planId: string; code: string; startDate: string; reasons: string[] }[]>(s, "admin_review_queue");
  return <PlansScreen plans={list.map((p) => ({ id: p.planId, plan: `Week of ${dayMonth(p.startDate)}`, home: `#${p.code}`, why: p.reasons.join(". ") || "Medical condition" }))} />;
}

import type { Metadata } from "next";
import { DataRequests, type DataRequest } from "@/components/admin/data-requests";
import { eraseHome, removeErasedPhotos } from "../day-actions";
import { TypedAllergies, type WaitingAllergy } from "@/components/admin/typed-allergies";
import { sampleIngredients } from "@/lib/domain/sample-ingredients";
import { matchAllergy } from "../day-actions";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ComplaintsScreen, OverviewScreen, PlansScreen, SafetyScreen, TodayScreen, type Need } from "@/components/admin/day-screens";
import { ChangesScreen, LeaveScreen, PayoutsScreen } from "@/components/admin/work-screens";
import { VisitNotesScreen, type VisitNote } from "@/components/admin/visit-notes-screen";
import { SettingsScreen, type SettingsData } from "@/components/admin/settings-screen";
import { AiScreen, type AiConfig } from "@/components/admin/ai-screen";
import { AnalyticsScreen } from "@/components/admin/analytics-screen";
import { PerformanceScreen } from "@/components/admin/performance-screen";
import { CustomersScreen } from "@/components/admin/customer-screens";
import { TeamScreen, UnavailableScreen } from "@/components/admin/team-screens";
import { buildBoard } from "@/lib/admin/board";
import { monthName, rangeOf, share, short, weekName } from "@/lib/admin/analytics";
import { tabOf } from "@/lib/admin/settings";
import { CONSENT_VERSION } from "@/lib/onboarding/service";
import { cookFigures, flagFor, needsAttention, totals, type CookStats } from "@/lib/admin/performance";
import { ADMIN_ROLES, roleMatrix } from "@/lib/admin/team";
import type { Complaint } from "@/lib/admin/complaints";
import { isLiveOn } from "@/lib/admin/overlap";
import { allowedPages, complaintRows, todayVisits, visitLabel, visitNeeds } from "@/lib/admin/screens/day";
import { addDays, capital, columnDay, dayMonth, indiaDate, indiaTime, visitTime, weekLabel, weekStartOf } from "@/lib/admin/screens/format";
import { loadAdminData, loadPlanned } from "@/lib/admin/screens/port";
import { addToSafetyLog, closeComplaint, closeReport, coverLeave, decideChange, decideLeave, markPaid, recordAllPayouts, recordPayout, setPayRate, suspendFromComplaint } from "../day-actions";
import { sendCookNote } from "../day-actions";
import { saveAiConfig, saveArea, savePrices, saveSettings } from "../settings-actions";
import { changeRole, inviteStaff, resetAuthenticator, setStaffActive } from "../customer-actions";
import { Frame, isDate, NoAccess, one, signedIn, type Query } from "../load";

const TITLES: Record<string, string> = { overview: "Overview", today: "Operations today", complaints: "Complaints", safety: "Safety log", plans: "AI monitoring", leave: "Leave and replacement", payouts: "Cook payouts", changes: "Cook change requests", "visit-notes": "Visit notes", customers: "Customers", unavailable: "Unavailable items", team: "Admin team and roles", performance: "Cook performance", analytics: "Analytics", settings: "Settings", "ai-config": "AI configuration" };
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
    : screen === "leave" ? await leave(s)
    : screen === "payouts" ? await payouts(s, one(q.week))
    : screen === "changes" ? await changes(s)
    : screen === "visit-notes" ? await visitNotes(s, one(q.days) === "30" ? 30 : 7)
    : screen === "customers" ? await customers(s)
    : screen === "unavailable" ? await unavailable(s)
    : screen === "team" ? await team(s)
    : screen === "performance" ? await performance(s)
    : screen === "analytics" ? await analytics(s, one(q.range))
    : screen === "settings" ? await settings(s, one(q.tab), one(q.edit))
    : screen === "ai-config" ? <AiScreen config={await read<AiConfig>(s, "admin_ai_config")} onSave={saveAiConfig} />
    : await day(s, screen);
  return <Frame active={active}>{body}</Frame>;
}

async function read<T>(s: Session, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await s.db.rpc(fn, args);
  if (error) throw new Error(`Could not read ${fn}`);
  return data as T;
}

type QueueComplaint = Complaint & { code: string; home: string; area: string | null; cook: string | null; detail: string | null; phone: string | null; fromCook: boolean | null };
interface AdminQueue {
  complaints: QueueComplaint[];
  reports: { id: string; no: number; cook: string | null; phone: string | null; code: string | null; topic: string; detail: string; createdAt: string }[];
  changeRequests: { id: string; householdId: string; code: string }[];
  plansWaiting: { planId: string; householdId: string; code: string }[];
  needNewCook: { assignmentId: string; householdId: string; code: string }[];
}

const TYPES: Record<string, string> = { allergy_safety: "Allergy concern", food_quality: "Quality", cook_behaviour: "Cook behaviour", late_or_missed: "Late or missed", billing: "Billing", other: "Other" };
const ref = (id: string) => `#C-${id.slice(0, 4).toUpperCase()}`;
const when = (iso: string) => `${dayMonth(indiaDate(iso))}, ${indiaTime(iso)}`;

/** Overview and Operations today are the same figures laid out two ways. */
async function day(s: Session, screen: string) {
  const now = new Date();
  const minutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  const [loaded, q, limits, planned] = await Promise.all([loadAdminData(s.read, s.today, s.today), read<AdminQueue>(s, "admin_queue"), read<{ late: number; noShow: number }>(s, "visit_limits"), loadPlanned(s.read, [s.today])]);
  const data = { ...loaded, planned };
  const mealName = (meal: string) => meal.charAt(0).toUpperCase() + meal.slice(1);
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
    limits: { lateAfter: limits.late, noShowAfter: limits.noShow },
  });
  const { counts } = board;
  // a meal with no dish planned, or on hold, is not a visit anyone can make
  const due = board.visits.filter((v) => v.status !== "not_planned" && v.status !== "held");
  const total = due.length;
  const percent = total ? Math.round((counts.logged * 100) / total) : 0;
  const mayReview = allowedPages(s.me.session).includes("/admin/plans");
  const needs: Need[] = [
    { count: allergies.length, title: "Allergy reports", sub: allergies[0] ? `#${allergies[0].code}, reported ${when(allergies[0].openedAt)}` : "", href: "/admin/complaints?tab=safety", action: "Open report", urgent: true },
    ...visitNeeds(data, board, s.today, homeName),
    { count: board.openAssignments.length, title: "Homes waiting for a cook", sub: "No cook booked yet", href: "/admin/assignments?tab=empty", action: "Assign cook", urgent: true },
    { count: new Set(q.needNewCook.map((r) => r.householdId)).size, title: "Homes needing a new cook", sub: q.needNewCook[0] ? `#${q.needNewCook[0].code}, their cook needs replacing` : "", href: q.needNewCook[0] ? `/admin/assign?home=${q.needNewCook[0].householdId}&replace=${q.needNewCook[0].assignmentId}` : "/admin/assign", action: "Replace cook", urgent: true },
    { count: board.visitsWithoutCook.length, title: "Visits without a cook", sub: "Today", href: "/admin/schedule", action: "Replace cooks" },
    { count: board.changeRequests.length, title: "Cook change requests", sub: "Customers asked, you decide", href: "/admin/changes", action: "Review change requests" },
    { count: board.plansWaiting.length, title: "AI plans flagged for extra checks", sub: "Waiting for a review", href: mayReview ? "/admin/plans" : "", action: "Review plans" },
  ];
  const onShift = board.cooksOnShift.length;
  const approved = data.cooks.filter((c) => c.status === "approved" && c.active && !c.removed).length;

  if (screen === "overview") {
    const [o, cooks, paying] = await Promise.all([
      read<{ activeHomes: number; rating: number | null; ratings: number; held?: { code: string; day: string; slot: string }[] }>(s, "admin_overview"),
      // ratings by cook need their own permission; without it that popup is simply empty
      s.db.rpc("admin_cook_performance").then((r) => (r.data ?? []) as CookStats[]),
      // the same homes the card counts: those with an active subscription
      s.db.from("subscriptions").select("household_id").eq("status", "active").then((r) => new Set(((r.data ?? []) as { household_id: string }[]).map((x) => x.household_id))),
    ]);
    return (
      <OverviewScreen
        dateLine={`${columnDay(s.today).split(" ")[0]} ${dayMonth(s.today)}`}
        stats={[
          { label: "Active households", value: o.activeHomes, sub: "with an active plan", details: data.homes.filter((h) => paying.has(h.id)).map((h) => ({ label: homeName(h.id), value: `${h.people} ${h.people === 1 ? "person" : "people"} · ${due.filter((v) => v.householdId === h.id).length} meals today` })) },
          { label: "Cooks on shift", value: onShift, sub: `of ${approved} approved`, details: board.cooksOnShift.map((id) => ({ label: cookName(id), value: `${due.filter((v) => v.cookId === id).length} meals today` })) },
          { label: "Meals served today", value: `${counts.logged} of ${total}`, sub: total ? `${percent}% logged` : "no visits today", details: board.visits.map((v) => ({ label: `${mealName(v.meal)} · ${homeName(v.householdId)}`, value: `${cookName(v.cookId)} · ${visitLabel(v.status, v.start, minutes)}` })) },
          { label: "Average cook rating", value: o.rating ?? "–", sub: `${o.ratings} ratings`, details: cooks.filter((c) => c.ratings > 0).map((c) => ({ label: c.name, value: `${(c.tasteSum / c.ratings).toFixed(1)} from ${c.ratings} ratings` })) },
          { label: "Open complaints", value: q.complaints.length, sub: `${allergies.length} allergy reports`, tone: q.complaints.length ? "#C4281F" : undefined, details: q.complaints.map((c) => ({ label: `#${c.code} · ${TYPES[c.type]}`, value: when(c.openedAt) })) },
        ]}
        needs={o.held?.length ? [{ count: o.held.length, title: "Meals held for a safety check", sub: o.held.slice(0, 3).map((h) => `#${h.code} ${h.slot} ${h.day === s.today ? "today" : "tomorrow"}`).join(", "), href: "/admin/customers", action: "Open customers", urgent: true }, ...needs] : needs}
        glance={[{ label: "Logged", count: counts.logged }, { label: "Upcoming or due", count: counts.upcoming }, { label: "Late", count: counts.late }, { label: "No show", count: counts.noShow }, { label: "Waiting for a cook's reply", count: counts.awaitingReply }, { label: "Nothing planned", count: counts.notPlanned }, { label: "On hold for a safety check", count: counts.held }]}
      />
    );
  }
  return (
    <TodayScreen
      limits={limits}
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
        cooking: `${mealName(v.meal)} · ${planned.meals.find((d) => d.householdId === v.householdId && d.meal === v.meal)?.dish ?? "no dish planned"}`,
        status: visitLabel(v.status, v.start, minutes),
        tone: v.status === "logged" ? "green" : v.status === "no_show" ? "red" : v.status === "late" || v.status === "awaiting_reply" || v.status === "held" ? "amber" : "grey",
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
  // the database answers only a dietitian or the super admin (spec 021 AC-ALG-01); everyone else sees no card
  const waiting = await s.db.rpc("admin_pending_allergies");
  const ingredients = Object.values(sampleIngredients).map((i) => ({ id: i.id, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
  return <PlansScreen allergies={<TypedAllergies waiting={(waiting.data ?? []) as WaitingAllergy[]} ingredients={ingredients} match={matchAllergy} />} plans={list.map((p) => ({ id: p.planId, plan: `Week of ${dayMonth(p.startDate)}`, home: `#${p.code}`, why: p.reasons.join(". ") || "Medical condition" }))} />;
}

const LEAVE_STATUS = {
  requested: { label: "Waiting", tone: "amber" },
  approved: { label: "Approved", tone: "blue" },
  replacement_found: { label: "Replacement found", tone: "green" },
  declined: { label: "Declined", tone: "grey" },
} as const;

interface LeaveData {
  id: string; cook: string | null; day: string; reason: string; status: keyof typeof LEAVE_STATUS;
  visits: { assignmentId: string; code: string; area: string | null; meals: string[]; start: string; coveredBy: string | null }[];
  spare: { id: string; name: string | null }[];
}

async function leave(s: Session) {
  const list = await read<LeaveData[]>(s, "admin_leave");
  const approved = list.filter((l) => l.status === "approved" || l.status === "replacement_found");
  const date = (day: string) => `${columnDay(day).split(" ")[0]} ${dayMonth(day)}`;
  return (
    <LeaveScreen
      decide={decideLeave}
      cover={coverLeave}
      rows={list.map((l) => ({
        id: l.id,
        cook: l.cook ?? "Cook",
        dates: date(l.day),
        detail: `${l.reason} · ${l.visits.length} ${l.visits.length === 1 ? "visit" : "visits"}`,
        status: LEAVE_STATUS[l.status],
        waiting: l.status === "requested",
      }))}
      sorted={approved.reduce((n, l) => n + l.visits.filter((v) => v.coveredBy).length, 0)}
      open={approved.flatMap((l) => l.visits.filter((v) => !v.coveredBy).map((v) => ({
        key: l.id + v.assignmentId,
        leaveId: l.id,
        assignmentId: v.assignmentId,
        title: `#${v.code}${v.area ? ` · ${v.area}` : ""}`,
        sub: `${date(l.day)} · ${v.meals.join(", ")} at ${visitTime(v.start)} · for ${l.cook ?? "Cook"}`,
        spare: l.spare.map((c) => ({ id: c.id, name: c.name ?? "Cook" })),
      })))}
    />
  );
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

interface PayData {
  rate: number | null;
  rows: { cookId: string; cook: string | null; visits: number; paise: number | null; payoutId: string | null; paid: number | null; status: "processing" | "paid" | null }[];
}

/** Opens on the last week that has ended, the one that can be paid. */
async function payouts(s: Session, asked: string) {
  const thisWeek = weekStartOf(s.today);
  const week = isDate(asked) && weekStartOf(asked) <= thisWeek ? weekStartOf(asked) : addDays(thisWeek, -7);
  const d = await read<PayData>(s, "admin_payouts", { p_week: week });
  const ended = week < thisWeek;
  const { data: areas } = await s.db.from("cook_profiles").select("user_id,area");
  const toPay = d.rows.reduce((n, r) => n + (r.paid ?? r.paise ?? 0), 0);
  const paid = d.rows.filter((r) => r.status === "paid").length;
  const unpriced = d.rows.some((r) => r.paid === null && r.paise === null);
  const label = weekLabel(week);
  return (
    <PayoutsScreen
      week={week}
      title={week === addDays(thisWeek, -7) ? "This week" : label}
      previous={addDays(week, -7)}
      next={ended ? addDays(week, 7) : null}
      rate={d.rate === null ? "not set" : `${rupees(d.rate)} a visit`}
      firstRate={d.rate === null}
      superAdmin={s.me.session.adminRole === "super_admin"}
      today={s.today}
      tiles={[
        { label: "Week", value: label, sub: ended ? "Week ended" : "Week still running" },
        { label: "To pay", value: unpriced ? "—" : rupees(toPay), sub: unpriced ? "Set the pay rate first" : `${d.rows.length} ${d.rows.length === 1 ? "cook" : "cooks"}, ${paid} paid` },
        { label: "Visits", value: String(d.rows.reduce((n, r) => n + r.visits, 0)), sub: "marked served" },
        { label: "Held", value: "—", sub: "Holds are not built yet" },
      ]}
      rows={d.rows.map((r) => ({
        cookId: r.cookId,
        cook: r.cook ?? "Cook",
        area: (areas?.find((a) => a.user_id === r.cookId)?.area as string | null) ?? "",
        visits: r.visits,
        amount: r.paid !== null ? rupees(r.paid) : r.paise !== null ? rupees(r.paise) : "No rate",
        status: r.status === "paid" ? { label: "Paid", tone: "green" } : r.status === "processing" ? { label: "Processing", tone: "amber" } : { label: !ended ? "Week running" : r.paise ? "Ready" : "No rate", tone: ended && r.paise ? "green" : "grey" },
        payoutId: r.payoutId,
        canRecord: ended && !r.status && !!r.paise,
        canMarkPaid: r.status === "processing",
      }))}
      act={{ record: recordPayout, recordAll: recordAllPayouts, paid: markPaid, rate: setPayRate }}
    />
  );
}

async function visitNotes(s: Session, days: 7 | 30) {
  const list = await read<(Omit<VisitNote, "home" | "when"> & { code: string; home: string; date: string; slot: string })[]>(s, "admin_visit_notes", { p_days: days });
  return <VisitNotesScreen days={days} rows={list.map((r) => ({ ...r, home: `#${r.code} ${r.home}`, when: `${capital(r.slot)} · ${dayMonth(r.date)}` }))} />;
}

async function changes(s: Session) {
  const list = await read<{ id: string; code: string; home: string; reason: string; createdAt: string; cook: string | null }[]>(s, "admin_change_requests");
  return <ChangesScreen decide={decideChange} rows={list.map((r) => ({ id: r.id, home: `#${r.code} ${r.home}`, cook: r.cook ?? "none", reason: r.reason, asked: when(r.createdAt) }))} />;
}

interface CustomerData {
  householdId: string; code: string; name: string; area: string | null; phone: string | null; status: string | null; plan: string | null; trialEnds: string | null;
  people: number; cooks: string[]; openIssues: number;
}

async function customers(s: Session) {
  const list = await read<CustomerData[]>(s, "admin_customers");
  // the database answers only admins who may see requests; others get no card (spec 022)
  const asked = await s.db.rpc("admin_data_requests");
  return (
    <CustomersScreen
      requests={<DataRequests requests={(asked.data ?? []) as DataRequest[]} canDelete={s.me.session.adminRole === "super_admin"} erase={eraseHome} removeFiles={removeErasedPhotos} day={dayMonth} />}
      canAdd={["super_admin", "operations"].includes(s.me.session.adminRole ?? "")}
      rows={list.map((r) => {
        const trial = !!r.trialEnds && r.trialEnds >= s.today && r.status !== "cancelled";
        const status = r.status === "paused" ? { key: "paused", label: "Paused", tone: "amber" as const }
          : r.status === "cancelled" || r.status === "expired" ? { key: "ended", label: capital(r.status), tone: "grey" as const }
          : trial ? { key: "trial", label: "Trial", tone: "blue" as const }
          : r.status === "active" && r.cooks.length === 0 ? { key: "nocook", label: "Needs a cook", tone: "red" as const }
          : r.status === "active" ? { key: "active", label: "Active", tone: "green" as const }
          : { key: "none", label: r.status ? "Payment pending" : "No plan", tone: "grey" as const };
        return {
          id: r.householdId, code: r.code, name: r.name, area: r.area ?? "", phone: r.phone ?? "", people: r.people,
          plan: r.plan ? capital(r.plan) : "—", cook: r.cooks.join(", ") || "None", status,
          flag: r.openIssues ? `${r.openIssues} open ${r.openIssues === 1 ? "issue" : "issues"}` : trial ? `Trial ends ${dayMonth(r.trialEnds!)}` : null,
        };
      })}
    />
  );
}

interface OutData { item_id: string; household_id: string; family_name: string; ingredient: string; grams: number; swap_id: string | null; swap_name: string | null; swap_grams: number | null; answer: string | null }

/** One row for each item and the swap offered for it, with the homes it touches. No health detail is in these rows. */
async function unavailable(s: Session) {
  const list = await read<OutData[]>(s, "unavailable_items");
  const { data: homes } = list.length ? await s.db.from("households").select("id,area").in("id", list.map((r) => r.household_id)) : { data: [] };
  const area = (id: string) => (homes?.find((h) => h.id === id)?.area as string | null) ?? "";
  const groups = new Map<string, OutData[]>();
  for (const r of list) {
    const key = `${r.ingredient}|${r.swap_name ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const rows = [...groups].map(([key, g]) => {
    const areas = [...new Set(g.map((r) => area(r.household_id)).filter(Boolean))].join(", ");
    const answers = g.filter((r) => r.answer);
    return {
      key,
      item: g[0].ingredient,
      homes: `${g.length} ${g.length === 1 ? "home" : "homes"}${areas ? `: ${areas}` : ""}`,
      swap: g[0].swap_name ? `${g[0].swap_name}${g[0].swap_grams ? `, ${Math.round(g[0].swap_grams)} g` : ""}` : "No swap offered",
      check: g[0].swap_name ? "Passed the safety check for each home listed" : "The home has not been offered one",
      answer: answers.length ? { label: `${answers.length} answered`, tone: "green" as const } : { label: "Not sent", tone: "grey" as const },
    };
  });
  const first = list.find((r) => r.swap_name);
  return (
    <UnavailableScreen
      rows={rows}
      preview={first ? `Hello, ${first.ingredient.toLowerCase()} is not available this week. We suggest ${first.swap_name!.toLowerCase()} instead. Reply YES to use it or NO to keep ${first.ingredient.toLowerCase()}.` : null}
      tiles={[
        { label: "Items unavailable now", value: String(new Set(list.map((r) => r.ingredient)).size), sub: "in confirmed plans" },
        { label: "Homes affected", value: String(new Set(list.map((r) => r.household_id)).size), sub: "with something missing" },
        { label: "Sent today", value: "—", sub: "WhatsApp is not connected" },
        { label: "Swaps waiting", value: String(list.filter((r) => r.swap_id && !r.answer).length), sub: "for the home's answer" },
      ]}
    />
  );
}

const ROLE_LABEL: Record<string, string> = { super_admin: "Super admin", operations: "Operations", support: "Support", ai_quality: "AI quality" };

async function team(s: Session) {
  const d = await read<{
    members: { id: string; name: string | null; email: string | null; role: string; active: boolean; lastSignIn: string | null }[];
    invites: { email: string; role: string; expiresAt: string }[];
  }>(s, "admin_team");
  const matrix = roleMatrix();
  const { data: me } = await s.db.auth.getUser();
  // the screen shows the permission table; it cannot change it (AC-ADM-35)
  const has = (...actions: string[]) => ADMIN_ROLES.map((role) => !!matrix.find((m) => m.role === role)?.actions.some((a) => actions.includes(a)));
  return (
    <TeamScreen
      act={{ invite: inviteStaff, role: changeRole, active: setStaffActive, reset: resetAuthenticator }}
      roles={ADMIN_ROLES.map((r) => [r, ROLE_LABEL[r]] as [string, string])}
      staff={d.members.map((m) => ({
        id: m.id, name: m.name || m.email || "Staff", role: m.role, roleLabel: ROLE_LABEL[m.role] ?? m.role,
        lastActive: m.lastSignIn ? when(m.lastSignIn) : "Never", active: m.active, me: m.id === me.user?.id,
      }))}
      invites={d.invites.map((i) => ({ email: i.email, role: ROLE_LABEL[i.role] ?? i.role, until: dayMonth(indiaDate(i.expiresAt)) }))}
      abilities={[
        { label: "Assign cooks", roles: has("assign_cooks") },
        { label: "See health profiles (logged)", roles: has("reveal_health", "read_health") },
        { label: "Review flagged AI plans", roles: has("read_health") },
        { label: "Send WhatsApp messages to customers", roles: has("whatsapp") },
        { label: "Release cook payouts", roles: ADMIN_ROLES.map((r) => r === "super_admin") },
        { label: "Change AI configuration", roles: has("ai_config") },
        { label: "Manage admin team", roles: has("manage_team") },
      ]}
    />
  );
}

async function performance(s: Session) {
  const cooks = await read<CookStats[]>(s, "admin_cook_performance");
  const sum = totals(cooks);
  const percent = (v: number | null) => (v === null ? "—" : `${v}%`);
  return (
    <PerformanceScreen
      send={sendCookNote}
      tiles={[
        { label: "On time", value: percent(sum.onTime), sub: "last 30 days" },
        { label: "Average rating", value: sum.rating === null ? "—" : sum.rating.toFixed(1), sub: `from ${sum.ratings} ${sum.ratings === 1 ? "rating" : "ratings"}` },
        { label: "Requests declined", value: percent(sum.declined), sub: "target under 10%" },
        { label: "Hygiene checks passed", value: "—", sub: "not sent by the cook app yet" },
      ]}
      rows={cooks.map((c) => {
        const f = cookFigures(c);
        return { id: c.cookId, name: c.name, area: c.area, onTime: percent(f.onTime), rating: f.rating === null ? "—" : f.rating.toFixed(1), declined: percent(f.declined), issues: c.issues, flag: flagFor(c) };
      })}
      attention={needsAttention(cooks)}
    />
  );
}

interface Totals {
  households: number; cooksActive: number; cooksApproved: number; served: number; due: number; logged: number; retentionOf: number; retained: number; tasteSum: number; ratings: number;
  weeks: { monday: string; served: number }[];
  months: { month: string; households: number }[];
  areas: { area: string; households: number; cooks: number; due: number; late: number; tasteSum: number; ratings: number }[];
}

async function analytics(s: Session, asked: string | undefined) {
  const range = rangeOf(asked);
  const t = await read<Totals>(s, "admin_analytics", { p_days: range.days });
  const stars = (sum: number, count: number) => (count ? (sum / count).toFixed(1) : "—");
  return (
    <AnalyticsScreen
      range={range.key}
      tiles={[
        { label: "Active households", value: t.households.toLocaleString("en-IN"), sub: "subscribed now" },
        { label: "Cooks active", value: String(t.cooksActive), sub: `of ${t.cooksApproved} approved` },
        { label: "Meals served", value: t.served.toLocaleString("en-IN"), sub: t.due ? `${share(t.logged, t.due)} of due meals logged` : "none due yet" },
        { label: "Retention", value: share(t.retained, t.retentionOf), sub: t.retentionOf ? "after 3 months" : "no home is 3 months old yet" },
        { label: "Average cook rating", value: stars(t.tasteSum, t.ratings), sub: `${t.ratings} ${t.ratings === 1 ? "rating" : "ratings"}` },
      ]}
      weeks={t.weeks.map((w) => ({ label: weekName(w.monday), value: w.served, shown: short(w.served) }))}
      months={t.months.map((m) => ({ label: monthName(m.month), value: m.households, shown: short(m.households) }))}
      areas={t.areas.map((a) => ({ area: a.area || "No area given", households: a.households, cooks: a.cooks, late: share(a.late, a.due), rating: stars(a.tasteSum, a.ratings) }))}
    />
  );
}

async function settings(s: Session, tab: string | undefined, editing: string | undefined) {
  const data = await read<SettingsData>(s, "admin_settings");
  return <SettingsScreen tab={tabOf(tab)} data={data} editing={editing} consentVersion={CONSENT_VERSION} onSave={saveSettings} onArea={saveArea} onPrices={savePrices} />;
}

import { listCooks } from "../directory";
import { awaitingReply, bookingOn, isLiveOn, windowsOverlap } from "../overlap";
import { BOOKED, LIVE, type MealSlot } from "../types";
import type { CookStatus } from "../verification";
import { CHECKS, heldForCheck, MEAL_ORDER, nothingPlanned, VISIT_WINDOWS, type AdminAssignment, type AdminCook, type AdminData, type AdminHome, type CheckState } from "./data";
import { addDays, capital, columnDay, dayMonth, indiaDate, indiaTime, visitTime, weekLabel, weekStartOf } from "./format";

const running = (a: AdminAssignment, today: string) => LIVE.includes(a.status) && (a.endDate === null || a.endDate >= today);
const homeTitle = (h: AdminHome) => `#${h.code} ${h.name}`;
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
const nameOf = (data: AdminData, cookId: string | null) => data.cooks.find((c) => c.id === cookId)?.name ?? "Cook";

/** A home's meals: what the family asked for, and any meal a cook is already booked for. */
function mealsOf(data: AdminData, home: AdminHome, today: string): MealSlot[] {
  const booked = data.assignments.filter((a) => a.householdId === home.id && running(a, today)).flatMap((a) => a.meals);
  const all = new Set<MealSlot>([...home.meals, ...booked]);
  return MEAL_ORDER.filter((m) => all.has(m));
}

const assignmentOn = (data: AdminData, householdId: string, meal: MealSlot, date: string) =>
  bookingOn(data.assignments, householdId, meal, date);

const cookOn = (data: AdminData, a: AdminAssignment, date: string) => data.overrides.find((o) => o.assignmentId === a.id && o.date === date)?.cookId ?? a.cookId;

// ---------- Schedule ----------
export type CellState = "logged" | "missed" | "upcoming" | "unassigned" | "waiting" | "unplanned" | "held";
export interface ScheduleCell {
  date: string;
  state: CellState;
  label: string;
  cookId: string | null;
  assignmentId: string | null;
}
export interface ScheduleRowView {
  householdId: string;
  home: string;
  meal: MealSlot;
  cells: ScheduleCell[];
}

export function scheduleView(data: AdminData, weekStart: string, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  let emptyCount = 0;
  const rows: ScheduleRowView[] = [];
  for (const home of [...data.homes].sort(byName)) {
    for (const meal of mealsOf(data, home, today)) {
      const cells = days.map((date): ScheduleCell => {
        const log = data.logs.find((l) => l.householdId === home.id && l.date === date && l.meal === meal);
        const a = assignmentOn(data, home.id, meal, date);
        const cookId = a ? cookOn(data, a, date) : null;
        const assignmentId = a?.id ?? null;
        if (log) return { date, state: "logged", label: `✓ ${nameOf(data, log.cookId)}`, cookId: log.cookId, assignmentId };
        if (!cookId) {
          if (date >= today) emptyCount++;
          // a day that is over cannot be given a cook any more
          return { date, state: "unassigned", label: date >= today ? "Assign" : "–", cookId: null, assignmentId };
        }
        if (a && awaitingReply(a)) return { date, state: "waiting", label: `${date < today ? "No reply" : "Asked"} · ${nameOf(data, cookId)}`, cookId, assignmentId };
        if (date < today && nothingPlanned(data, home.id, meal, date)) return { date, state: "unplanned", label: "Nothing planned", cookId, assignmentId };
        if (date < today && heldForCheck(data, home.id, meal, date)) return { date, state: "held", label: "On hold", cookId, assignmentId };
        if (date < today) return { date, state: "missed", label: `Missed · ${nameOf(data, cookId)}`, cookId, assignmentId };
        return { date, state: "upcoming", label: nameOf(data, cookId), cookId, assignmentId };
      });
      rows.push({ householdId: home.id, home: home.name, meal, cells });
    }
  }
  return {
    weekStart,
    label: weekLabel(weekStart),
    days: days.map((date) => ({ date, label: columnDay(date), today: date === today })),
    previous: addDays(weekStart, -7),
    next: addDays(weekStart, 7),
    rows,
    emptyCount,
  };
}

/** The panel under the schedule for one meal on one day, with who else could take that day (AC-ADM-16). */
export function mealPanel(data: AdminData, householdId: string, meal: MealSlot, date: string, today: string) {
  const home = data.homes.find((h) => h.id === householdId);
  const a = home && assignmentOn(data, householdId, meal, date);
  const log = data.logs.find((l) => l.householdId === householdId && l.date === date && l.meal === meal);
  if (!home || (!a && !log)) return null;
  const cookId = log?.cookId ?? (a ? cookOn(data, a, date) : null);
  const canChange = !!a && !log && date >= today;
  const others = canChange
    ? data.cooks.filter((c) => c.status === "approved" && c.active && !c.suspended && !c.removed && c.id !== cookId).sort(byName).map((c) => ({ id: c.id, name: c.name }))
    : [];
  return {
    title: `${columnDay(date)} · ${home.name} · ${capital(meal)}`,
    assignmentId: a?.id ?? null,
    date,
    cook: cookId ? nameOf(data, cookId) : "No cook",
    status: log ? `Logged at ${indiaTime(log.at)}` : a && awaitingReply(a) ? "Waiting for the cook to accept" : date >= today ? "Upcoming" : nothingPlanned(data, householdId, meal, date) ? "Nothing was planned" : heldForCheck(data, householdId, meal, date) ? "Was on hold for a safety check" : "Missed",
    made: log && log.dishes.length ? log.dishes.join(", ") : "Nothing logged",
    others,
  };
}

// ---------- All assignments ----------
export interface AssignmentListRow {
  householdId: string;
  home: string;
  meal: string;
  slot: MealSlot;
  cook: string | null;
  /** A cook was asked for this meal and has not accepted. */
  waiting: boolean;
  from: string;
  until: string;
  assignmentId: string | null;
  /** Set when the meal has a cook now and is open from this later day (YYYY-MM-DD). */
  openFrom?: string;
}

export function assignmentsView(data: AdminData, today: string, filter: { tab: "all" | "empty" | "ending"; q: string }) {
  const soon = addDays(today, 7);
  const rows: (AssignmentListRow & { ending: boolean })[] = [];
  for (const home of [...data.homes].sort(byName)) {
    for (const meal of mealsOf(data, home, today)) {
      const list = data.assignments
        .filter((a) => a.householdId === home.id && a.meals.includes(meal) && a.cookId !== null && running(a, today))
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const base = { householdId: home.id, home: homeTitle(home), meal: capital(meal), slot: meal };
      if (!list.length) {
        rows.push({ ...base, cook: null, waiting: false, from: "-", until: "-", assignmentId: null, ending: false });
        continue;
      }
      const names = [...new Set(list.map((a) => nameOf(data, a.cookId) + (awaitingReply(a) ? " (asked)" : "")))];
      const end = list.some((a) => a.endDate === null) ? null : list.map((a) => a.endDate!).sort().at(-1)!;
      rows.push({
        ...base,
        cook: names.join(", "),
        waiting: list.some(awaitingReply),
        from: dayMonth(list[0].startDate),
        until: end ? dayMonth(end) : "No end date",
        assignmentId: list.at(-1)!.id,
        ending: end !== null && end <= soon,
      });
      // MYAI-037: a booking that was stopped leaves the days after it open, and those need a cook before they come
      const open = data.assignments
        .filter((a) => a.householdId === home.id && a.meals.includes(meal) && a.cookId === null && a.status === "needs_assignment" && a.startDate > today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
      if (open) rows.push({ ...base, cook: null, waiting: false, from: dayMonth(open.startDate), until: open.endDate ? dayMonth(open.endDate) : "No end date", assignmentId: null, openFrom: open.startDate, ending: false });
    }
  }
  const counts = { all: rows.length, empty: rows.filter((r) => r.cook === null).length, ending: rows.filter((r) => r.ending).length };
  const q = filter.q.trim().toLowerCase();
  const shown = rows
    .filter((r) => (filter.tab === "empty" ? r.cook === null : filter.tab === "ending" ? r.ending : true))
    .filter((r) => !q || r.home.toLowerCase().includes(q) || (r.cook ?? "").toLowerCase().includes(q));
  return { counts, rows: shown };
}

// ---------- Cooks and verification ----------
export type VerifyTab = "new" | "documents" | "background" | "trial" | "approved" | "rejected";
const TAB_STATUS: Record<VerifyTab, CookStatus | null> = { new: "submitted", documents: "documents_checked", background: "background_check", trial: null, approved: "approved", rejected: "rejected" };
export const STEP_LABEL: Record<CookStatus, string> = { submitted: "New", documents_checked: "Documents", background_check: "Background check", approved: "Approved", rejected: "Rejected" };
const doneCount = (c: AdminCook) => CHECKS.filter((k) => c.checks[k.key] === "done").length;

export function verificationView(data: AdminData, filter: { tab: VerifyTab; selected: string | null }) {
  const cooks = data.cooks.filter((c) => !c.removed);
  const inTab = (tab: VerifyTab) => cooks.filter((c) => c.status === TAB_STATUS[tab]);
  const counts = { new: 0, documents: 0, background: 0, trial: 0, approved: 0, rejected: 0 };
  for (const tab of Object.keys(counts) as VerifyTab[]) counts[tab] = inTab(tab).length;
  const rows = inTab(filter.tab)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b))
    .map((c) => ({
      id: c.id,
      name: c.name,
      sub: [c.area, c.cuisines[0] ?? c.skills[0]].filter(Boolean).join(" · "),
      applied: dayMonth(indiaDate(c.createdAt)),
      status: c.status,
      step: STEP_LABEL[c.status],
      done: `${doneCount(c)} of ${CHECKS.length}`,
    }));
  const chosen = cooks.find((c) => c.id === filter.selected) ?? cooks.find((c) => c.id === rows[0]?.id);
  const selected = chosen
    ? {
        id: chosen.id,
        name: chosen.name,
        status: chosen.status,
        sub: [chosen.area, chosen.experienceYears === null ? "" : `${chosen.experienceYears} years of experience`, `applied ${dayMonth(indiaDate(chosen.createdAt))}`].filter(Boolean).join(" · "),
        tags: [...chosen.cuisines, ...chosen.skills],
        checks: CHECKS.map((k) => ({ ...k, state: (chosen.checks[k.key] ?? "not_started") as CheckState })),
        canApprove: chosen.status === "background_check" && doneCount(chosen) === CHECKS.length,
      }
    : null;
  return { tab: filter.tab, counts, rows, selected };
}

// ---------- Cook directory and profile ----------
export type DirectoryTab = "all" | "active" | "leave" | "paused" | "suspended";
export type CookState = "Active" | "Paused" | "Suspended";
const stateOf = (c: AdminCook): CookState => (c.suspended ? "Suspended" : c.active ? "Active" : "Paused");

function weekVisits(data: AdminData, cookId: string, today: string): number {
  return scheduleView(data, weekStartOf(today), today).rows.flatMap((r) => r.cells).filter((c) => c.cookId === cookId).length;
}

const homesToday = (data: AdminData, cookId: string, today: string) =>
  new Set(data.assignments.filter((a) => a.cookId === cookId && isLiveOn(a, today)).map((a) => a.householdId)).size;

export function directoryView(data: AdminData, today: string, filter: { tab: DirectoryTab; area: string; skill: string }) {
  const cooks = data.cooks.filter((c) => c.status === "approved" && !c.removed && !c.applicant).sort(byName);
  const counts = {
    all: cooks.length,
    active: cooks.filter((c) => stateOf(c) === "Active").length,
    leave: 0,
    paused: cooks.filter((c) => stateOf(c) === "Paused").length,
    suspended: cooks.filter((c) => stateOf(c) === "Suspended").length,
  };
  const wanted: Record<DirectoryTab, CookState | null | undefined> = { all: undefined, active: "Active", leave: null, paused: "Paused", suspended: "Suspended" };
  const rows = cooks
    .filter((c) => wanted[filter.tab] === undefined || stateOf(c) === wanted[filter.tab])
    .filter((c) => !filter.area || c.area === filter.area || c.travelAreas.includes(filter.area))
    .filter((c) => !filter.skill || c.skills.includes(filter.skill))
    .map((c) => ({ id: c.id, name: c.name, area: c.area ?? "", homes: homesToday(data, c.id, today), visits: weekVisits(data, c.id, today), skills: c.skills, status: stateOf(c) }));
  const unique = (list: string[]) => [...new Set(list.filter(Boolean))].sort();
  return { counts, rows, areas: unique(cooks.map((c) => c.area ?? "")), skills: unique(cooks.flatMap((c) => c.skills)) };
}

export function profileView(data: AdminData, cookId: string, today: string) {
  const c = data.cooks.find((x) => x.id === cookId && !x.removed);
  if (!c) return null;
  const homes = data.assignments
    .filter((a) => a.cookId === c.id && running(a, today))
    .flatMap((a) => {
      const h = data.homes.find((x) => x.id === a.householdId);
      return h
        ? [{ assignmentId: a.id, householdId: h.id, home: homeTitle(h), meals: capital(a.meals.join(", ")), until: a.endDate ? dayMonth(a.endDate) : "No end date" }]
        : [];
    })
    .sort((a, b) => a.home.localeCompare(b.home));
  return {
    id: c.id,
    name: c.name,
    area: c.area ?? "",
    travelAreas: c.travelAreas,
    skills: c.skills,
    specialDishes: c.specialDishes,
    phone: c.phone ?? "",
    joined: new Date(c.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }),
    status: stateOf(c),
    visits: weekVisits(data, c.id, today),
    homes,
    documents: CHECKS.map((k) => ({ label: k.label, state: (c.checks[k.key] ?? "not_started") as CheckState })),
  };
}

// ---------- Assign a cook ----------
export interface AssignFilters {
  area?: boolean;
  skill?: boolean;
  free?: boolean;
  fewest?: boolean;
}

export function assignView(data: AdminData, householdId: string, today: string, filters: AssignFilters) {
  const home = data.homes.find((h) => h.id === householdId);
  if (!home) return null;
  const meals = mealsOf(data, home, today);
  const windows = meals.map((m) => VISIT_WINDOWS[m]);
  const from = home.startDate && home.startDate > today ? home.startDate : today;
  const until = home.endDate && home.endDate >= from ? home.endDate : null;
  // the home's own bookings are not a clash: its cook is already there at that time. A paused home keeps its cook's hour
  const booked = data.assignments.filter((a) => a.householdId !== home.id && a.cookId !== null && BOOKED.includes(a.status));
  const freeLabel = windows.length === 1 ? "Free at the visit" : windows.length === 2 ? "Free at both visits" : "Free at all visits";
  const listed = listCooks(data.cooks.filter((c) => !c.removed), data.assignments, { area: filters.area ? home.area : undefined, skills: filters.skill ? ["Allergy-aware"] : undefined }, today);
  let cooks = listed.map((row) => {
    const busy = windows.filter((w) => booked.some((a) => a.cookId === row.id && (a.endDate === null || a.endDate >= from) && windowsOverlap(a.window, w)));
    return {
      id: row.id,
      name: row.name,
      sub: [row.area, `${row.homesToday} ${row.homesToday === 1 ? "home" : "homes"} today`].filter(Boolean).join(" · "),
      homes: row.homesToday,
      free: busy.length === 0,
      badge: busy.length === 0 ? freeLabel : `Busy ${busy.map((w) => visitTime(w.start)).join(", ")}`,
      skills: row.skills,
    };
  });
  if (filters.free) cooks = cooks.filter((c) => c.free);
  // the admin asks for this order; the default stays by name, and nothing here scores a cook (FR-COOK-02)
  if (filters.fewest) cooks = [...cooks].sort((a, b) => a.homes - b.homes);
  return {
    home: {
      id: home.id,
      title: [`#${home.code}`, home.area].filter(Boolean).join(" · "),
      area: home.area,
      noAddress: home.hasAddress === false,
      plan: home.planKind === "trial" ? "Free trial" : home.planKind ? capital(home.planKind) : "No plan yet",
      people: home.people,
      meals: `${meals.length * 7} a week`,
      mealList: meals,
      starts: until ? `${dayMonth(from)} to ${dayMonth(until)}` : dayMonth(from),
      from,
      until,
      visits: windows.map((w) => visitTime(w.start)).join(", ").replace(/, ([^,]*)$/, " and $1"),
      freeLabel,
    },
    needs: [...home.avoid.map((a) => (/allerg/i.test(a) ? capital(a) : `${capital(a)} allergy`)), ...home.diets.map((d) => capital(d.replace(/_/g, " ")))],
    cooks,
  };
}

import type { LogRow } from "./intake";

/**
 * Nutrition and Meal history views (spec 009 part C, AC-EAT-19 to 23). Pure rules over rows the screens already read.
 * Only CONFIRMED meals count; the newest answer for a meal and person wins (AC-EAT-06); a day with nothing confirmed is "not logged",
 * never zero (AC-EAT-19). Nothing here invents a number the verified table does not hold (AC-EAT-21).
 */
export interface DayMeal {
  mealId: string;
  slot: string;
  dish: string | null;
}
export interface DayFacts {
  /** `YYYY-MM-DD`. */
  date: string;
  meals: DayMeal[];
}
export interface Goals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** The same band as the plan screen (006 AC-PLN-03): within 5% of the calorie goal (AC-EAT-20). */
export const ON_TARGET_BAND = 0.05;
const SLOT_ORDER = ["breakfast", "lunch", "snack", "dinner"];

/** The last `count` days ending on `endDate`, oldest first. */
export function weekDates(endDate: string, count: number): string[] {
  const [y, m, d] = endDate.split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parts = (date: string) => date.split("-").map(Number) as [number, number, number];

/** "11 to 17 December", or "27 November to 3 December" across a month (the design's header line). */
export function rangeLabel(dates: string[]): string {
  const [, m1, d1] = parts(dates[0]);
  const [, m2, d2] = parts(dates[dates.length - 1]);
  return m1 === m2 ? `${d1} to ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} to ${d2} ${MONTHS[m2 - 1]}`;
}

/** "Wed 16 Dec". */
export function shortDay(date: string): string {
  const [y, m, d] = parts(date);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/** The newest confirmation row for each meal of this person. */
function newestByMeal(logs: LogRow[], profileId: string): Map<string, LogRow> {
  const newest = new Map<string, LogRow>();
  for (const l of logs) {
    if (l.profileId !== profileId) continue;
    const seen = newest.get(l.mealId);
    if (!seen || Date.parse(l.loggedAt) > Date.parse(seen.loggedAt)) newest.set(l.mealId, l);
  }
  return newest;
}

interface DayTotals {
  date: string;
  /** Meals with an answer (Ate it, Partly or Skipped). */
  confirmed: number;
  mealCount: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Verified, confirmed totals for one day. Estimated rows stay out (SAF-09, AC-EAT-16). */
function totalsFor(day: DayFacts, newest: Map<string, LogRow>): DayTotals {
  const t: DayTotals = { date: day.date, confirmed: 0, mealCount: day.meals.length, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const m of day.meals) {
    const l = newest.get(m.mealId);
    if (!l || l.outcome === "unconfirmed") continue;
    t.confirmed += 1;
    if (l.outcome === "skipped" || l.source === "estimated") continue;
    t.kcal += l.kcal ?? 0;
    t.proteinG += l.proteinG ?? 0;
    t.carbsG += l.carbsG ?? 0;
    t.fatG += l.fatG ?? 0;
  }
  return t;
}

const round = (n: number) => Math.round(n);
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const LETTER = ["S", "M", "T", "W", "T", "F", "S"];
export const dayLetter = (date: string) => LETTER[new Date(`${date}T00:00:00Z`).getUTCDay()];

// ---------- Calories tab ----------
export interface CalorieDay {
  date: string;
  letter: string;
  /** Null when nothing was confirmed that day: shown as "not logged", not zero. */
  kcal: number | null;
  notLogged: boolean;
  onTarget: boolean;
}
export interface CaloriesView {
  days: CalorieDay[];
  average: number | null;
  daysOnTarget: { onTarget: number; logged: number; text: string };
  byMeal: { slot: string; kcal: number }[];
}

export function caloriesView(days: DayFacts[], logs: LogRow[], profileId: string, goalKcal: number): CaloriesView {
  const newest = newestByMeal(logs, profileId);
  const rows: CalorieDay[] = days.map((d) => {
    const t = totalsFor(d, newest);
    const logged = t.confirmed > 0;
    return { date: d.date, letter: dayLetter(d.date), kcal: logged ? round(t.kcal) : null, notLogged: !logged, onTarget: logged && Math.abs(t.kcal - goalKcal) / goalKcal <= ON_TARGET_BAND };
  });
  const logged = rows.filter((r) => r.kcal !== null);
  const onTarget = logged.filter((r) => r.onTarget).length;
  const avg = mean(logged.map((r) => r.kcal as number));

  const bySlot = new Map<string, number[]>();
  for (const d of days) {
    for (const m of d.meals) {
      const l = newest.get(m.mealId);
      if (!l || (l.outcome !== "full" && l.outcome !== "partial") || l.source === "estimated") continue;
      bySlot.set(m.slot, [...(bySlot.get(m.slot) ?? []), l.kcal ?? 0]);
    }
  }
  const byMeal = [...bySlot.entries()]
    .sort((a, b) => SLOT_ORDER.indexOf(a[0]) - SLOT_ORDER.indexOf(b[0]))
    .map(([slot, xs]) => ({ slot, kcal: round(mean(xs) as number) }));

  return {
    days: rows,
    average: avg === null ? null : round(avg),
    daysOnTarget: { onTarget, logged: logged.length, text: logged.length ? `${onTarget} of ${logged.length}` : "None yet" },
    byMeal,
  };
}

// ---------- Macros tab ----------
export interface MacroRow {
  key: "carbs" | "fat" | "protein";
  label: string;
  /** Average grams over logged days; null when no day is logged. */
  averageG: number | null;
  /** Share of macro calories (4, 9, 4 kcal a gram), as a whole percent. */
  averagePct: number | null;
  goalPct: number;
}
export interface MacrosView {
  rows: MacroRow[];
  note: string | null;
}

export function macrosView(days: DayFacts[], logs: LogRow[], profileId: string, goals: Goals): MacrosView {
  const newest = newestByMeal(logs, profileId);
  const logged = days.map((d) => totalsFor(d, newest)).filter((t) => t.confirmed > 0);
  const avg = (f: (t: DayTotals) => number) => mean(logged.map(f));
  const c = avg((t) => t.carbsG);
  const f = avg((t) => t.fatG);
  const p = avg((t) => t.proteinG);
  const kc = c === null || f === null || p === null ? null : c * 4 + f * 9 + p * 4;
  const share = (g: number | null, per: number) => (g === null || !kc ? null : round(((g * per) / kc) * 100));
  const goalPct = (g: number, per: number) => round(((g * per) / goals.kcal) * 100);
  const rows: MacroRow[] = [
    { key: "carbs", label: "Carbohydrates", averageG: c === null ? null : round(c), averagePct: share(c, 4), goalPct: goalPct(goals.carbsG, 4) },
    { key: "fat", label: "Fat", averageG: f === null ? null : round(f), averagePct: share(f, 9), goalPct: goalPct(goals.fatG, 9) },
    { key: "protein", label: "Protein", averageG: p === null ? null : round(p), averagePct: share(p, 4), goalPct: goalPct(goals.proteinG, 4) },
  ];
  const protein = rows[2];
  const gap = protein.averagePct === null ? 0 : protein.goalPct - protein.averagePct;
  return { rows, note: gap >= 3 ? `Protein is ${gap}% under your goal` : null };
}

// ---------- Nutrients tab ----------
export interface NutrientRow {
  name: string;
  status: "not_available";
  text: string;
}

/**
 * Fibre, sodium, calcium, iron and vitamin C (AC-EAT-21). The verified table holds only calories, protein, carbohydrates, fat and fibre
 * per ingredient, and a confirmation stores only calories and the three macros, so no nutrient figure can be given yet. Every row says so
 * instead of showing a made-up number. They get real values once the dataset is extended (Needs from you).
 */
export function nutrientsView(): NutrientRow[] {
  return ["Fibre", "Sodium", "Calcium", "Iron", "Vitamin C"].map((name) => ({ name, status: "not_available", text: "not available yet" }));
}

// ---------- Score ----------
export type ScoreBandName = "Excellent" | "Very good" | "Good" | "Needs attention";
export const scoreBand = (n: number): ScoreBandName => (n >= 90 ? "Excellent" : n >= 75 ? "Very good" : n >= 60 ? "Good" : "Needs attention");

export interface ScorePart {
  name: string;
  points: number;
  max: number;
}
export interface DayScore {
  total: number;
  band: ScoreBandName;
  parts: ScorePart[];
  /** Components with no data today: left out, and the score is scaled to the points that can be scored (AC-EAT-22). */
  leftOut: { name: string; max: number }[];
  possible: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const one = (n: number) => Math.round(n * 10) / 10;

/**
 * The day score out of 100 from confirmed meals only (AC-EAT-22). Calories near goal 25, protein 20, macro balance 10, meals confirmed 10.
 * Fibre and key nutrients (20) and sodium under limit (15) have no data yet, so they are listed as left out and the rest is scaled to 100.
 * Returns null before anything is confirmed.
 */
export function scoreDay(day: DayFacts, logs: LogRow[], profileId: string, goals: Goals): DayScore | null {
  const t = totalsFor(day, newestByMeal(logs, profileId));
  if (t.confirmed === 0) return null;

  const dev = Math.abs(t.kcal - goals.kcal) / goals.kcal;
  const calories = 25 * clamp01(1 - Math.max(0, dev - ON_TARGET_BAND) / 0.25);
  const protein = 20 * clamp01(t.proteinG / goals.proteinG);
  const macroKcal = t.carbsG * 4 + t.fatG * 9 + t.proteinG * 4;
  const goalKcal = goals.carbsG * 4 + goals.fatG * 9 + goals.proteinG * 4;
  const diff = macroKcal
    ? Math.abs((t.carbsG * 4) / macroKcal - (goals.carbsG * 4) / goalKcal) + Math.abs((t.fatG * 9) / macroKcal - (goals.fatG * 9) / goalKcal) + Math.abs((t.proteinG * 4) / macroKcal - (goals.proteinG * 4) / goalKcal)
    : 2;
  const balance = 10 * clamp01(1 - diff / 0.3);
  const meals = 10 * (t.confirmed / Math.max(1, t.mealCount));

  const parts: ScorePart[] = [
    { name: "Calories near goal", points: one(calories), max: 25 },
    { name: "Protein", points: one(protein), max: 20 },
    { name: "Macro balance", points: one(balance), max: 10 },
    { name: "Meals confirmed", points: one(meals), max: 10 },
  ];
  const possible = parts.reduce((s, p) => s + p.max, 0);
  const total = Math.min(100, round(((calories + protein + balance + meals) / possible) * 100));
  return {
    total,
    band: scoreBand(total),
    parts,
    leftOut: [{ name: "Fibre and key nutrients", max: 20 }, { name: "Sodium under limit", max: 15 }],
    possible,
  };
}

// ---------- Meal history ----------
export type HistoryWord = "Eaten" | "Partly eaten" | "Skipped" | "Not logged";
export interface HistoryMeal {
  slot: string;
  dish: string | null;
  word: HistoryWord;
}
export interface HistoryDay {
  date: string;
  kcal: number | null;
  confirmedText: string;
  confirmed: number;
  mealCount: number;
  meals: HistoryMeal[];
}
export interface HistoryView {
  days: HistoryDay[];
  summary: { confirmed: number; mealCount: number; confirmedText: string; averageKcal: number | null };
  footnote: string;
}

const WORD: Record<LogRow["outcome"], HistoryWord> = { full: "Eaten", partial: "Partly eaten", skipped: "Skipped", unconfirmed: "Not logged" };

/** Past days, newest first as given, each meal as Eaten, Partly eaten, Skipped or Not logged (AC-EAT-23). */
export function historyView(days: DayFacts[], logs: LogRow[], profileId: string): HistoryView {
  const newest = newestByMeal(logs, profileId);
  const out: HistoryDay[] = days.map((d) => {
    const t = totalsFor(d, newest);
    const notLogged = t.mealCount - t.confirmed;
    return {
      date: d.date,
      kcal: t.confirmed > 0 ? round(t.kcal) : null,
      confirmedText: notLogged === 0 ? `${t.confirmed} of ${t.mealCount} confirmed` : `${t.confirmed} of ${t.mealCount} · ${notLogged} not logged`,
      confirmed: t.confirmed,
      mealCount: t.mealCount,
      meals: d.meals.map((m) => ({ slot: m.slot, dish: m.dish, word: WORD[newest.get(m.mealId)?.outcome ?? "unconfirmed"] })),
    };
  });
  const confirmed = out.reduce((s, d) => s + d.confirmed, 0);
  const mealCount = out.reduce((s, d) => s + d.mealCount, 0);
  const avg = mean(out.filter((d) => d.kcal !== null).map((d) => d.kcal as number));
  return {
    days: out,
    summary: { confirmed, mealCount, confirmedText: `${confirmed} of ${mealCount} meals confirmed`, averageKcal: avg === null ? null : round(avg) },
    footnote: "Meals you did not confirm show as not logged and are not counted.",
  };
}

import { daysBetween, parseIsoDate, weekdayIndex } from "../onboarding/dates";

/**
 * The month calendar on the Pause screen, as the design draws it (board "Customer App: Pause service"): a Monday-first grid, a tap for
 * the first day and a tap for the last, and a line saying "Thu 24 to Sun 27 Dec · 4 days paused". Pure, so the screen only draws it.
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = (n: number) => String(n).padStart(2, "0");

export function monthGrid(year: number, month: number): (string | null)[][] {
  const lead = weekdayIndex({ y: year, m: month, d: 1 });
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export const monthTitle = (year: number, month: number): string => `${MONTHS[month - 1]} ${year}`;

export function shiftMonth(at: { year: number; month: number }, delta: number): { year: number; month: number } {
  const index = at.year * 12 + (at.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export interface DayRange {
  start: string | null;
  end: string | null;
}

/** The first tap is the first day, the next tap on or after it is the last day, and any tap after that starts again. */
export function pickRange(current: DayRange, tapped: string): DayRange {
  if (!current.start || current.end) return { start: tapped, end: null };
  if (tapped < current.start) return { start: tapped, end: null };
  return { start: current.start, end: tapped };
}

export function rangeSummary(start: string | null, end: string | null): string {
  if (!start) return "Pick the first day, then the last day";
  const s = parseIsoDate(start);
  if (!end || !s) return "Now pick the last day";
  const e = parseIsoDate(end);
  if (!e) return "Now pick the last day";
  const days = daysBetween(s, e) + 1;
  const part = (d: typeof s) => `${DAYS[weekdayIndex(d)]} ${d.d}`;
  const mon = (d: typeof s) => MONTHS[d.m - 1].slice(0, 3);
  const tail = `· ${days} ${days === 1 ? "day" : "days"} paused`;
  if (days === 1) return `${part(s)} ${mon(s)} ${tail}`;
  if (s.m === e.m && s.y === e.y) return `${part(s)} to ${part(e)} ${mon(e)} ${tail}`;
  return `${part(s)} ${mon(s)} to ${part(e)} ${mon(e)} ${tail}`;
}

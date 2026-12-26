import { mealDate } from "./cutoff";

export interface WeekRow {
  id: string;
  status: string;
  start_date: string;
  end_date: string;
}

const AGREED = ["confirmed", "in_progress", "completed"];

/**
 * What a home whose confirmed week is running out has to do so that cooking goes on. Nothing makes the next week by itself, so without
 * this a finished week would stay on the screen. Null while the last confirmed week still has a day after tomorrow, or while a person checks
 * the next one.
 */
export function nextWeek(plans: WeekRow[], today: string): { todo: "make" | "confirm"; from: string; ended: boolean } | null {
  const last = plans.filter((p) => AGREED.includes(p.status)).map((p) => p.end_date).sort().pop();
  if (!last || last > mealDate(today, 1)) return null;
  const ahead = plans.filter((p) => !AGREED.includes(p.status) && p.end_date > last && p.end_date >= today);
  if (ahead.some((p) => p.status === "pending_dietitian_review")) return null;
  const after = mealDate(last, 1);
  return { todo: ahead.length ? "confirm" : "make", from: after > today ? after : today, ended: last < today };
}

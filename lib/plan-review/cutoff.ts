import { parseIsoDate } from "../onboarding/dates";

/** The ISO date of plan day `day` (0 is the start date). */
export function mealDate(startDate: string, day: number): string {
  const p = parseIsoDate(startDate);
  if (!p) throw new Error(`bad start date: ${startDate}`);
  return new Date(Date.UTC(p.y, p.m - 1, p.d + day)).toISOString().slice(0, 10);
}

/** AC-PLN-14: 6 pm India time (12:30 UTC) the evening before the meal's date. */
export function cutoffInstant(date: string): Date {
  const p = parseIsoDate(date);
  if (!p) throw new Error(`bad date: ${date}`);
  return new Date(Date.UTC(p.y, p.m - 1, p.d - 1, 12, 30));
}

export function isBeforeCutoff(date: string, now: Date): boolean {
  return now.getTime() < cutoffInstant(date).getTime();
}

/** Today's date in India, whatever the clock or time zone of the caller. */
export function indiaToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

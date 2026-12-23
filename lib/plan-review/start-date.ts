import { VISIT_WINDOWS } from "../admin/screens/data";
import type { MealSlot } from "../ai/types";
import { indiaToday, mealDate } from "./cutoff";

/** How long before a visit starts a meal can still be asked for on the same day. */
const NOTICE_MINUTES = 60;
/** How far ahead a start date can be chosen (the database holds the same limit). */
export const MAX_DAYS_AHEAD = 30;

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const indiaMinutes = (now: Date) => (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;

/** The meals of `date` that can still be cooked, seen from `now`. A later day has them all; a past day has none. */
export function slotsOpen(date: string, wanted: MealSlot[], now: Date): MealSlot[] {
  const today = indiaToday(now);
  if (date > today) return wanted;
  if (date < today) return [];
  return wanted.filter((s) => indiaMinutes(now) <= minutes(VISIT_WINDOWS[s].start) - NOTICE_MINUTES);
}

/** The earliest day cooking can start: today while at least one wanted meal is still open, else tomorrow. */
export function firstStart(wanted: MealSlot[], now: Date): string {
  const today = indiaToday(now);
  return slotsOpen(today, wanted, now).length ? today : mealDate(today, 1);
}

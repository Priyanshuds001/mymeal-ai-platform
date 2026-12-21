import type { Outcome } from "./confirm";

/** One row of `consumption_logs`, as the screens read it. */
export interface LogRow {
  mealId: string;
  profileId: string;
  outcome: Outcome;
  source: "verified" | "estimated";
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  loggedAt: string;
}

export interface DayIntake {
  /** Verified, confirmed calories and macros (full and partial only). */
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Estimated items stay in their own column and never join the verified total (SAF-09). */
  estimatedKcal: number;
  hasEstimates: boolean;
  confirmed: number;
  /** Meals answered Ate it or Partly (a skipped answer is confirmed but was not eaten). */
  eaten: number;
  mealCount: number;
  nothingConfirmed: boolean;
}

/**
 * A person's intake for one day from CONFIRMED meals only (AC-EAT-13). The newest row for a meal and person is the one that counts
 * (AC-EAT-06). Skipped, unconfirmed and meals with no row add nothing. `mealIds` are the meals of that day the person eats.
 */
export function dayIntake(logs: LogRow[], profileId: string, mealIds: string[]): DayIntake {
  const day = new Set(mealIds);
  const newest = new Map<string, LogRow>();
  for (const l of logs) {
    if (l.profileId !== profileId || !day.has(l.mealId)) continue;
    const seen = newest.get(l.mealId);
    if (!seen || Date.parse(l.loggedAt) > Date.parse(seen.loggedAt)) newest.set(l.mealId, l);
  }
  const out: DayIntake = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, estimatedKcal: 0, hasEstimates: false, confirmed: 0, eaten: 0, mealCount: mealIds.length, nothingConfirmed: true };
  for (const l of newest.values()) {
    if (l.outcome === "unconfirmed") continue;
    out.confirmed += 1;
    if (l.outcome === "skipped") continue;
    out.eaten += 1;
    if (l.source === "estimated") {
      out.estimatedKcal += l.kcal ?? 0;
      out.hasEstimates = true;
      continue;
    }
    out.kcal += l.kcal ?? 0;
    out.proteinG += l.proteinG ?? 0;
    out.carbsG += l.carbsG ?? 0;
    out.fatG += l.fatG ?? 0;
  }
  out.nothingConfirmed = out.confirmed === 0;
  return out;
}

const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Goal minus confirmed. Never a negative number: over the goal it says "Over by N" (AC-EAT-14). */
export function remainingLine(goalKcal: number, eatenKcal: number): { remaining: number; text: string; over: boolean } {
  const left = Math.round(goalKcal - eatenKcal);
  if (left < 0) return { remaining: 0, text: `Over by ${KCAL.format(-left)} kcal`, over: true };
  return { remaining: left, text: `${KCAL.format(left)} kcal remaining`, over: false };
}

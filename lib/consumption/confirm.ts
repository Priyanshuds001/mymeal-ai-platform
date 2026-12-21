/**
 * Confirming what was eaten (spec 009, AC-EAT-01, 03, 04, 06, 08). Pure rules; the database function `confirm_meal` enforces the same
 * checks, so a phone that skips these still cannot record a meal that was not served.
 */
export type Outcome = "full" | "partial" | "skipped" | "unconfirmed";
export type PartialShare = "half" | "most";

/** "About half" and "Most of it" (spec 009 Needs from you, default). */
export const PARTIAL_SHARES: Record<PartialShare, number> = { half: 0.5, most: 0.75 };
export const CHANGE_WINDOW_HOURS = 48;

export interface Figures {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** The planned portion times what was eaten. An unconfirmed meal has no figures at all (AC-EAT-08). */
export function eatenFigures(planned: Figures, outcome: Outcome, share?: PartialShare): Figures | null {
  if (outcome === "unconfirmed") return null;
  let k = 0;
  if (outcome === "full") k = 1;
  if (outcome === "partial") {
    if (!share || !(share in PARTIAL_SHARES)) throw new Error("Partly needs a share");
    k = PARTIAL_SHARES[share];
  }
  return { kcal: planned.kcal * k, proteinG: planned.proteinG * k, carbsG: planned.carbsG * k, fatG: planned.fatG * k };
}

/** The meal states from the moment the cook has served it. */
const SERVED_OR_LATER: ReadonlySet<string> = new Set(["served", "confirmed_eaten", "partially_eaten", "skipped", "unconfirmed"]);

export type ConfirmCheck = { ok: true } | { ok: false; reason: string };

/** A meal can be confirmed once served, and changed for 48 hours after it was served (AC-EAT-01, 06). */
export function canConfirmMeal(status: string, servedAt: string | null, now: Date): ConfirmCheck {
  if (!SERVED_OR_LATER.has(status)) return { ok: false, reason: "Your cook has not served this meal yet" };
  if (!servedAt) return { ok: false, reason: "We do not know when this meal was served yet" };
  const hours = (now.getTime() - Date.parse(servedAt)) / 3_600_000;
  if (hours > CHANGE_WINDOW_HOURS) return { ok: false, reason: "This can no longer be changed here. Ask support if it is wrong." };
  return { ok: true };
}

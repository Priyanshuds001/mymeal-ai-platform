/** Cook performance (spec 018 part A). The database counts; the percentages, flag and reasons are decided here. */
export interface CookStats {
  cookId: string;
  name: string;
  area: string;
  /** Visits that were due in the last 30 days, and how many started in time. */
  due: number;
  onTime: number;
  late: number;
  asked: number;
  declined: number;
  /** The stars families gave this cook, and how many gave any. The name is from when it was the taste of the dish. */
  tasteSum: number;
  ratings: number;
  /** Complaints opened in the last 30 days, by type, and safety complaints still open. */
  issues: number;
  safetyOpen: number;
  kinds: Record<string, number>;
}

export type Flag = "Act now" | "Review" | "Watch" | "Top" | "Good";

/** A cook with fewer visits than this has too little to judge. */
const ENOUGH_VISITS = 5;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const average = (sum: number, count: number) => (count ? Math.round((sum / count) * 10) / 10 : null);

export const cookFigures = (c: CookStats) => ({ onTime: percent(c.onTime, c.due), rating: average(c.tasteSum, c.ratings), declined: percent(c.declined, c.asked) });

export function totals(cooks: CookStats[]) {
  const sum = (k: "due" | "onTime" | "asked" | "declined" | "tasteSum" | "ratings") => cooks.reduce((n, c) => n + c[k], 0);
  return { onTime: percent(sum("onTime"), sum("due")), rating: average(sum("tasteSum"), sum("ratings")), ratings: sum("ratings"), declined: percent(sum("declined"), sum("asked")) };
}

export function flagFor(c: CookStats): Flag | null {
  if (c.safetyOpen > 0) return "Act now";
  if (c.due < ENOUGH_VISITS) return null;
  const onTime = c.onTime / c.due;
  if (onTime < 0.8 || c.issues >= 4) return "Act now";
  if (c.issues >= 2 || onTime < 0.9) return "Review";
  if (c.issues === 1 || (c.asked > 0 && c.declined / c.asked > 0.1)) return "Watch";
  const rating = average(c.tasteSum, c.ratings);
  return c.issues === 0 && onTime >= 0.98 && rating !== null && rating >= 4.8 ? "Top" : "Good";
}

const KIND: Record<string, string> = {
  allergy_safety: "allergy or safety", food_quality: "food quality", cook_behaviour: "behaviour", late_or_missed: "late or missed", billing: "billing", other: "other",
};

function reasons(c: CookStats): string {
  const out: string[] = [];
  if (c.safetyOpen) out.push("an open safety complaint");
  if (c.late) out.push(`late or missed ${c.late} ${c.late === 1 ? "time" : "times"} in 30 days`);
  for (const [kind, n] of Object.entries(c.kinds)) out.push(`${n} ${KIND[kind] ?? "other"} ${n === 1 ? "complaint" : "complaints"}`);
  const line = out.join(", ");
  return line ? `${line[0].toUpperCase()}${line.slice(1)}.` : "";
}

export function needsAttention(cooks: CookStats[]) {
  const rank = { "Act now": 0, Review: 1 } as const;
  return cooks
    .map((c) => ({ ...c, flag: flagFor(c) }))
    .filter((c): c is CookStats & { flag: "Act now" | "Review" } => c.flag === "Act now" || c.flag === "Review")
    .sort((a, b) => rank[a.flag] - rank[b.flag] || a.name.localeCompare(b.name))
    .map((c) => ({ cookId: c.cookId, name: c.name, area: c.area, flag: c.flag, reasons: reasons(c) }));
}

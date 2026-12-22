/** Spec 018 part C: what the Settings screens read from a form and how they label it. */

export type AreaState = "open" | "waitlist" | "not_launched";
export type SettingsTab = "areas" | "notifications" | "languages" | "terms";

export const tabOf = (asked: string | undefined): SettingsTab =>
  asked === "notifications" || asked === "languages" || asked === "terms" ? asked : "areas";

/** Full and almost full are worked out from the cooks who list the area; open, waitlist and not launched are the admin's choice. */
export function areaStatus(a: { status: AreaState; cooks: number; capacity: number }): { label: string; tone: "green" | "amber" | "red" | "grey" } {
  const full = a.capacity > 0 && a.cooks >= a.capacity;
  if (a.status === "not_launched") return { label: "Not launched", tone: "grey" };
  if (a.status === "waitlist") return { label: full ? "Full: waitlist" : "Waitlist", tone: "red" };
  if (full) return { label: "Full", tone: "red" };
  return a.capacity > 0 && a.cooks >= a.capacity - 1 ? { label: "Almost full", tone: "amber" } : { label: "Open", tone: "green" };
}

/** Indian pin codes, separated by commas. Null when one of them is not a pin code. */
export function pinList(text: string): string[] | null {
  const pins = text.split(",").map((p) => p.trim()).filter(Boolean);
  return pins.every((p) => /^[1-9][0-9]{5}$/.test(p)) ? pins : null;
}

/** "1,500.50" is 150050. Null when left empty, undefined when it is not a price (up to ₹1,00,000). */
export function rupeesToPaise(text: string): number | null | undefined {
  const t = text.replace(/[,\s]/g, "");
  if (!t) return null;
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(t)) return undefined;
  const paise = Math.round(Number(t) * 100);
  return paise > 0 && paise <= 10_000_000 ? paise : undefined;
}

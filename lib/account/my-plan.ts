/**
 * My plan (spec 013, AC-ACC-07 to 10): the plan's name, whether the cook may be shown yet, and the rules for asking for a different cook.
 * Pure rules, no I/O. The plan name has no effect on targets or safety; targets come from 001.
 */
const NAMES: Record<string, string> = {
  lose: "Lean and Green",
  maintain: "Balanced Plate",
  gain: "Strong and Steady",
  healthy_growth: "Growing Well",
};

/** One shared goal gives that goal's name; different goals, or none, give "Household plan" (AC-ACC-08). */
export function planName(goals: string[]): string {
  const unique = [...new Set(goals)];
  return unique.length === 1 && Object.prototype.hasOwnProperty.call(NAMES, unique[0]) ? NAMES[unique[0]] : "Household plan";
}

export const REASON_MIN = 10;
export const REASON_MAX = 500;

export function validateChangeReason(input: string): { ok: true; reason: string } | { ok: false; message: string } {
  const reason = input.trim();
  if (reason.length < REASON_MIN) return { ok: false, message: `Please tell us a little more (at least ${REASON_MIN} characters).` };
  if (reason.length > REASON_MAX) return { ok: false, message: `Please keep it under ${REASON_MAX} characters.` };
  return { ok: true, reason };
}

/** One open request per household (AC-ACC-09). */
export function canRequestChange(requests: { status: string }[]): { ok: true } | { ok: false; message: string } {
  return requests.some((r) => r.status === "open") ? { ok: false, message: "You already have a request open" } : { ok: true };
}

export function decisionLine(status: "open" | "approved" | "declined"): string {
  if (status === "approved") return "We are finding you a new cook.";
  if (status === "declined") return "Our team has decided to keep your cook for now.";
  return "Our team is looking at your request.";
}

const ASSIGNING = { kind: "assigning", text: "Our team is assigning your cook." } as const;

/** The cook is shown only once they have accepted the home, and only with a name (007 AC-ADM-13). */
export function cookCardFor(a: { status: string; cookName?: string | null } | null): { kind: "assigning"; text: string } | { kind: "assigned"; name: string } {
  if (!a || !a.cookName || (a.status !== "accepted" && a.status !== "active")) return ASSIGNING;
  return { kind: "assigned", name: a.cookName };
}

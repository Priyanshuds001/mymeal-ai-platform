import { parseIsoDate } from "../onboarding/dates";

/**
 * A day typed into a phone text box, as an ISO date (spec 012 AC-NAT-07, AC-NAT-10). A phone has no date input that works everywhere,
 * so the Pause screen takes text. Accepts 2026-12-25, 25/12/2026 and 25-12-2026 (day first, the way people in India write it).
 * Returns null for anything else, including a day that does not exist, so the screen can ask again instead of guessing.
 */
export function parseDayInput(text: string): string | null {
  const s = text.trim();
  const iso = parseIsoDate(s);
  if (iso) return s;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (!m) return null;
  const candidate = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return parseIsoDate(candidate) ? candidate : null;
}

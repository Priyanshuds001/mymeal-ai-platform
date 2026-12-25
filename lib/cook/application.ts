/** The cook's application (spec 008 A, AC-COOK-05 and 07). Pure rules, no I/O. */
import type { CookStatus } from "../admin/verification";

export type DocumentKind = "photo_id" | "address_proof" | "hygiene" | "experience";
export type Part = "morning" | "afternoon" | "evening";
export const PARTS: Part[] = ["morning", "afternoon", "evening"];
export const AREAS = ["Baner", "Aundh", "Balewadi", "Pashan", "Kothrud", "Viman Nagar"];
export const LANGUAGES = ["Hindi", "Marathi", "English", "Gujarati"];
export const CUISINES = ["North Indian", "South Indian", "Maharashtrian", "Gujarati", "Continental", "Chinese"];
export const SKILLS = ["Diabetes-friendly", "High protein", "Low oil", "Low sodium", "Allergy-aware", "Jain cooking", "Upvas cooking"];

export interface Application {
  name: string;
  homeArea: string;
  travelAreas: string[];
  years: number;
  languages: string[];
  cuisines: string[];
  skills: string[];
  documents: DocumentKind[];
  backgroundCheck: boolean;
  /** "weekday-part", Monday is 0. */
  slots: string[];
  homesPerDay: number;
}

export const emptyApplication = (): Application => ({
  name: "", homeArea: "", travelAreas: [], years: 0, languages: [], cuisines: [], skills: [],
  documents: [], backgroundCheck: false, slots: [], homesPerDay: 1,
});

export const toggle = <T>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
export const toggleSlot = (slots: string[], weekday: number, part: Part) => toggle(slots, `${weekday}-${part}`);

export function missingFor(step: 1 | 2 | 3, a: Application): string[] {
  const need: [boolean, string][] =
    step === 1
      ? [[!a.name.trim(), "your full name"], [!a.homeArea.trim(), "your home area"], [!a.travelAreas.length, "an area you can travel to"], [!a.languages.length, "a language"], [!a.cuisines.length, "a cuisine"]]
      : step === 2
        ? [[!a.documents.includes("photo_id"), "your photo ID"], [!a.documents.includes("address_proof"), "your address proof"], [!a.backgroundCheck, "your agreement to a background check"]]
        : [[!a.slots.length, "a time you can work"]];
  return need.filter(([missing]) => missing).map(([, what]) => what);
}

export type StepState = "done" | "now" | "waiting";

export function statusSteps(status: CookStatus): { title: string; note: string; state: StepState }[] {
  const reached = status === "documents_checked" ? 2 : status === "background_check" ? 3 : status === "approved" ? 4 : 1;
  const all = [
    { title: "Application sent", done: "We have your application", now: "", waiting: "" },
    { title: "Documents checked", done: "Your documents are fine", now: "In progress. Our team is reading them", waiting: "Starts after you send your application" },
    { title: "Background check", done: "Finished", now: "In progress", waiting: "Starts after your documents are checked" },
    { title: "Approved", done: "You can receive job requests", now: "Our team is making the decision", waiting: "You can then receive job requests" },
  ];
  return all.map((s, i) => {
    // MYAI-032: nothing more happens to a refused application, so no step says it is still to come
    if (status === "rejected" && i >= reached) return { title: s.title, note: i === reached ? "Your application was not approved" : "", state: "waiting" as const };
    const state: StepState = i < reached ? "done" : i === reached && status !== "rejected" ? "now" : "waiting";
    return { title: s.title, note: s[state], state };
  });
}

export function statusHead(status: CookStatus, reason?: string | null) {
  if (status === "approved") return { title: "Approved", note: "You can take jobs once our team has set up your cook account." };
  if (status === "rejected") return { title: "Not approved", note: `Your application was not approved.${reason ? ` ${reason}` : ""}` };
  return { title: "Under review", note: "We will notify you. You cannot receive jobs until you are approved." };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Today, 10:12 am" as board 40 writes it, in India time. */
export function sentLabel(iso: string, now = new Date()) {
  const india = (d: Date) => new Date(d.getTime() + 330 * 60_000);
  const at = india(new Date(iso));
  const day = at.toISOString().slice(0, 10) === india(now).toISOString().slice(0, 10) ? "Today" : `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
  const hours = at.getUTCHours();
  return `${day}, ${hours % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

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
    const state: StepState = i < reached ? "done" : i === reached && status !== "rejected" ? "now" : "waiting";
    return { title: s.title, note: s[state], state };
  });
}

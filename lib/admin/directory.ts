import { cookFreeOn, isLiveOn } from "./overlap";
import type { Assignment, Cook, Window } from "./types";

/**
 * The cook directory for admins (FR-COOK-02, FR-ADM-10). It filters and lists; it never ranks, scores or picks.
 * The order is by name so no cook is first because of how they were measured. The admin chooses.
 */
export interface DirectoryFilters {
  /** Matches the cook's own area or any area they travel to. */
  area?: string;
  /** The cook needs every one of these skills. */
  skills?: string[];
  /** Cooks with at most this many homes today. */
  maxHomes?: number;
  /** Cooks free for this window on this date. */
  freeOn?: { date: string; window: Window };
}

export interface DirectoryRow {
  id: string;
  name: string;
  area?: string;
  travelAreas: string[];
  skills: string[];
  homesToday: number;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function listCooks(cooks: Cook[], assignments: Assignment[], filters: DirectoryFilters, today: string): DirectoryRow[] {
  const live = assignments.filter((a) => a.cookId !== null);
  const rows: DirectoryRow[] = [];
  for (const c of cooks) {
    // only an approved, active, unsuspended cook can be chosen (AC-ADM-07)
    if (c.status !== "approved" || !c.active || c.suspended) continue;
    if (filters.area && !((c.area !== undefined && same(c.area, filters.area)) || c.travelAreas.some((t) => same(t, filters.area!)))) continue;
    if (filters.skills?.some((s) => !c.skills.includes(s))) continue;
    const homesToday = new Set(live.filter((a) => a.cookId === c.id && isLiveOn(a, today)).map((a) => a.householdId)).size;
    if (filters.maxHomes !== undefined && homesToday > filters.maxHomes) continue;
    if (filters.freeOn && !cookFreeOn(c, live, filters.freeOn.date, filters.freeOn.window)) continue;
    rows.push({ id: c.id, name: c.name, area: c.area, travelAreas: c.travelAreas, skills: c.skills, homesToday });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

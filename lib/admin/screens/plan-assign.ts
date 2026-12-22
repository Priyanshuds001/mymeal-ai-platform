import type { SessionUser } from "../../auth/types";
import { assign } from "../assignment";
import type { MealSlot } from "../types";
import { MEAL_ORDER, VISIT_WINDOWS, type AdminData } from "./data";

export interface AssignInput {
  householdId: string;
  meals: MealSlot[];
  from: string;
  until: string | null;
  cookId: string;
  /** Why the admin saves despite a warning (AC-ADM-14). */
  reason: string;
}

export type AssignPlan =
  | { ok: true; items: { meal: MealSlot; visitStart: string; visitEnd: string }[] }
  | { ok: false; error: string; warnings: string[] };

/** The server action and the database check who is signed in; this only needs the rules to run. */
const PLANNER: SessionUser = { role: "admin", adminRole: "operations", active: true };

const refuse = (error: string, warnings: string[] = []): AssignPlan => ({ ok: false, error, warnings });

/** Runs spec 007's assignment rules once for each meal chosen, before anything is written. */
export function planAssignment(data: AdminData, input: AssignInput, today: string): AssignPlan {
  const home = data.homes.find((h) => h.id === input.householdId);
  if (!home) return refuse("Choose a home");
  const cook = data.cooks.find((c) => c.id === input.cookId && !c.removed);
  if (!cook) return refuse("Choose a cook");
  const meals = MEAL_ORDER.filter((m) => input.meals.includes(m));
  if (!meals.length) return refuse("Choose at least one meal");
  if (input.from < today) return refuse("Choose today or a later date");

  const warnings = new Set<string>();
  for (const meal of meals) {
    const result = assign(
      PLANNER,
      { id: `new-${meal}`, householdId: home.id, cookId: null, status: "needs_assignment", meals: [meal], startDate: input.from, endDate: input.until, window: VISIT_WINDOWS[meal] },
      cook,
      { assignments: data.assignments, household: { id: home.id, area: home.area }, override: { reason: "check" } },
    );
    if (!result.ok) return refuse(result.error);
    for (const w of result.warnings) {
      // no screen records availability yet, so a cook with none is not "outside" it
      if (w.kind === "outside_availability" && !cook.availability.length) continue;
      warnings.add(w.message);
    }
  }
  if (warnings.size && !input.reason.trim()) return refuse("Fix the warnings or give a reason to continue", [...warnings]);
  return { ok: true, items: meals.map((meal) => ({ meal, visitStart: VISIT_WINDOWS[meal].start, visitEnd: VISIT_WINDOWS[meal].end })) };
}

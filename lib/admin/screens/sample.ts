import type { AdminCook, AdminData, AdminHome, AdminAssignment } from "./data";

/** Made-up data shaped like the design boards, for the screen tests. No page imports this. */
export const SAMPLE_TODAY = "2026-12-17";

const cook = (id: string, name: string, over: Partial<AdminCook> = {}): AdminCook => ({
  id, name, status: "approved", active: true, suspended: false, removed: false, area: "Baner", travelAreas: [], skills: ["Low oil"], languages: ["Marathi"],
  cuisines: ["North Indian"], experienceYears: 6, specialDishes: ["Rajma", "Dal baati"], createdAt: "2026-12-16T05:00:00Z", availability: [], leaveDates: [], checks: {}, ...over,
});
const home = (id: string, code: string, name: string, over: Partial<AdminHome> = {}): AdminHome => ({
  id, code, name, area: "Baner", people: 3, meals: ["lunch", "dinner"], diets: ["vegetarian"], avoid: ["peanut"], startDate: "2026-12-14", planKind: "weekly", ...over,
});
const asg = (id: string, householdId: string, cookId: string, meal: "lunch" | "dinner", over: Partial<AdminAssignment> = {}): AdminAssignment => ({
  id, householdId, cookId, status: "accepted", meals: [meal], startDate: "2026-12-01", endDate: null,
  window: meal === "lunch" ? { start: "11:00", end: "12:00" } : { start: "18:30", end: "19:30" }, declineReason: null, ...over,
});

export const SAMPLE: AdminData = {
  cooks: [
    cook("s", "Sunita", { skills: ["Low oil", "Allergy-aware"], createdAt: "2025-03-02T05:00:00Z" }),
    cook("l", "Lata", { skills: ["Diabetes-friendly"] }),
    cook("r", "Rekha Pawar", { status: "submitted", checks: { photo_id: "done", address_proof: "done", police: "in_progress" } }),
  ],
  homes: [home("k", "2041", "Kulkarni", { code: "H-2041" }), home("j", "1988", "Joshi", { code: "H-1988", avoid: [] })],
  assignments: [asg("a1", "k", "s", "lunch"), asg("a2", "j", "l", "lunch"), asg("a3", "j", "l", "dinner", { endDate: "2026-12-19" })],
  overrides: [],
  logs: [{ householdId: "k", date: "2026-12-14", meal: "lunch", cookId: "s", at: "2026-12-14T06:12:00Z", dishes: ["Paneer bhurji", "Roti"] }],
};

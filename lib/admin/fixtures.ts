import type { Assignment, Cook } from "./types";

/** An approved, free cook in Baner who can work every morning. Tests change one field at a time. */
export function cook(over: Partial<Cook> = {}): Cook {
  return {
    id: "c1",
    name: "Sunita",
    status: "approved",
    active: true,
    suspended: false,
    area: "Baner",
    travelAreas: ["Aundh"],
    skills: ["allergy_aware", "jain"],
    availability: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "06:00", end: "12:00" })),
    leaveDates: [],
    ...over,
  };
}

/** A request for one cook at one home, 8 to 10 in the morning, from 1 Jan 2027 with no end. */
export function assignment(over: Partial<Assignment> = {}): Assignment {
  return {
    id: "a1",
    householdId: "h1",
    cookId: null,
    status: "needs_assignment",
    meals: ["breakfast"],
    startDate: "2027-01-01",
    endDate: null,
    window: { start: "08:00", end: "10:00" },
    ...over,
  };
}

export const TODAY = "2027-01-05";

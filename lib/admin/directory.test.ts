import { describe, expect, it } from "vitest";
import * as directory from "./directory";
import { listCooks } from "./directory";
import { assignment, cook, TODAY } from "./fixtures";

describe("cook directory (AC-ADM-08, 09)", () => {
  it("lists only approved, active, unsuspended cooks (AC-ADM-07)", () => {
    const rows = listCooks(
      [cook({ id: "a", name: "Approved" }), cook({ id: "b", name: "Pending", status: "documents_checked" }), cook({ id: "c", name: "Off", active: false }), cook({ id: "d", name: "Held", suspended: true }), cook({ id: "e", name: "Rejected", status: "rejected" })],
      [],
      {},
      TODAY,
    );
    expect(rows.map((r) => r.name)).toEqual(["Approved"]);
  });

  it("is sorted by name, whatever order it was given in", () => {
    const rows = listCooks([cook({ id: "1", name: "Zoya" }), cook({ id: "2", name: "anita" }), cook({ id: "3", name: "Meena" })], [], {}, TODAY);
    expect(rows.map((r) => r.name)).toEqual(["anita", "Meena", "Zoya"]);
  });

  it("filters by area, including the areas a cook travels to, ignoring case", () => {
    const cooks = [cook({ id: "1", name: "A", area: "Baner", travelAreas: [] }), cook({ id: "2", name: "B", area: "Kothrud", travelAreas: ["Aundh"] })];
    expect(listCooks(cooks, [], { area: "baner" }, TODAY).map((r) => r.id)).toEqual(["1"]);
    expect(listCooks(cooks, [], { area: "AUNDH" }, TODAY).map((r) => r.id)).toEqual(["2"]);
    expect(listCooks(cooks, [], { area: "Pune" }, TODAY)).toEqual([]);
  });

  it("filters by skills: a cook needs all of them (allergy skills, Jain, diabetes-friendly)", () => {
    const cooks = [cook({ id: "1", name: "A", skills: ["jain"] }), cook({ id: "2", name: "B", skills: ["jain", "diabetes_friendly"] })];
    expect(listCooks(cooks, [], { skills: ["jain"] }, TODAY).map((r) => r.id)).toEqual(["1", "2"]);
    expect(listCooks(cooks, [], { skills: ["jain", "diabetes_friendly"] }, TODAY).map((r) => r.id)).toEqual(["2"]);
  });

  it("counts the homes a cook has today and filters by workload", () => {
    const cooks = [cook({ id: "1", name: "Busy" }), cook({ id: "2", name: "Free" })];
    const live = [
      assignment({ id: "x", householdId: "h1", cookId: "1", status: "active" }),
      assignment({ id: "y", householdId: "h2", cookId: "1", status: "accepted" }),
      assignment({ id: "z", householdId: "h3", cookId: "1", status: "cancelled" }),
      assignment({ id: "w", householdId: "h4", cookId: "1", status: "active", startDate: "2027-02-01" }),
    ];
    const rows = listCooks(cooks, live, {}, TODAY);
    expect(rows.find((r) => r.id === "1")!.homesToday).toBe(2);
    expect(rows.find((r) => r.id === "2")!.homesToday).toBe(0);
    expect(listCooks(cooks, live, { maxHomes: 1 }, TODAY).map((r) => r.id)).toEqual(["2"]);
  });

  it("filters by free visits: available in the window and not already booked then", () => {
    const cooks = [cook({ id: "1", name: "Booked" }), cook({ id: "2", name: "Free" }), cook({ id: "3", name: "Evening only", availability: [{ weekday: 1, start: "16:00", end: "20:00" }] })];
    const live = [assignment({ cookId: "1", status: "active", window: { start: "08:00", end: "09:00" } })];
    const free = listCooks(cooks, live, { freeOn: { date: TODAY, window: { start: "08:30", end: "09:30" } } }, TODAY);
    expect(free.map((r) => r.id)).toEqual(["2"]);
  });

  it("shows area, skills and homes today, and no distance until locations exist", () => {
    const [row] = listCooks([cook()], [], {}, TODAY);
    expect(row).toMatchObject({ id: "c1", name: "Sunita", area: "Baner", skills: ["allergy_aware", "jain"], homesToday: 0 });
    expect(row).not.toHaveProperty("distanceKm");
  });

  it("never ranks or scores: nothing exported, and no row field, is a score or a best match", () => {
    for (const name of Object.keys(directory)) expect(name).not.toMatch(/rank|score|best|match|recommend|suggest/i);
    const [row] = listCooks([cook()], [], {}, TODAY);
    for (const key of Object.keys(row)) expect(key).not.toMatch(/rank|score|best|match|recommend|rating/i);
  });
});

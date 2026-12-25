import { describe, expect, it } from "vitest";
import { addCookAccount, loadAdminData, loadPlanned, plainError, type AccountPort, type ReadDb } from "./port";

const rows: Record<string, Record<string, unknown>[]> = {
  cook_profiles: [{ user_id: "s", area: "Baner", travel_areas: ["Aundh"], cuisines: [], skills: ["Jain"], languages: ["Marathi"], experience_years: 4, verification_status: "approved", created_at: "2025-03-02T00:00:00Z", suspended: false, removed_at: null, special_dishes: ["Rajma"] }],
  users: [{ id: "s", full_name: "Sunita", phone: "919900000000", active: true }],
  availability: [{ cook_id: "s", weekday: 0, start_time: "10:00:00", end_time: "13:00:00" }],
  assignments: [{ id: "a1", household_id: "k", cook_id: "s", status: "accepted", meals: ["lunch"], start_date: "2026-12-01", end_date: null, visit_start: "11:00:00", visit_end: "12:00:00", decline_reason: null }],
  assignment_overrides: [{ assignment_id: "a1", day: "2026-12-18", cook_id: "l" }],
};
const rpcs: Record<string, unknown> = {
  admin_homes: [{ id: "k", code: "H-K", name: "Kulkarni", area: "Baner", people: 3, meals: ["lunch"], diets: [], avoid: ["peanut"], startDate: "2026-12-21", planKind: "weekly" }],
  admin_logs: [{ householdId: "k", date: "2026-12-14", meal: "lunch", cookId: "s", at: "2026-12-14T06:00:00Z", dishes: ["Poha"] }],
  cook_documents: [{ key: "photo_id", state: "done" }, { key: "made_up", state: "done" }, "junk"],
};

const db = (fail?: string): ReadDb => ({
  async select(table) {
    return table === fail ? { data: null, error: { message: "permission denied for table secret" } } : { data: rows[table] ?? [], error: null };
  },
  async rpc(fn) {
    return { data: rpcs[fn] ?? null, error: null };
  },
});

describe("admin data from the database", () => {
  it("turns rows into what the screens use", async () => {
    const data = await loadAdminData(db(), "2026-12-14", "2026-12-20");
    expect(data.cooks[0]).toMatchObject({ id: "s", name: "Sunita", travelAreas: ["Aundh"], status: "approved", checks: { photo_id: "done" }, availability: [{ weekday: 0, start: "10:00", end: "13:00" }] });
    expect(data.cooks[0].checks).not.toHaveProperty("made_up");
    expect(data.assignments[0].window).toEqual({ start: "11:00", end: "12:00" });
    expect(data.overrides).toEqual([{ assignmentId: "a1", date: "2026-12-18", cookId: "l" }]);
    expect(data.homes[0].code).toBe("H-K");
  });

  it("fails loudly without passing on the database's words", async () => {
    await expect(loadAdminData(db("assignments"), "2026-12-14", "2026-12-20")).rejects.toThrow("Could not read assignments");
  });

  it("reads what is planned for each day, and a failed read is an error, not an empty day", async () => {
    const asked: unknown[] = [];
    const read = (error: { message: string } | null): ReadDb => ({ ...db(), async rpc(fn, args) {
      asked.push([fn, args]);
      return { data: error ? null : [{ householdId: "k", meal: "lunch", dish: "Dal" }], error };
    } });
    expect(await loadPlanned(read(null), ["2026-12-14", "2026-12-15"])).toEqual({
      days: ["2026-12-14", "2026-12-15"],
      meals: [{ householdId: "k", date: "2026-12-14", meal: "lunch", dish: "Dal" }, { householdId: "k", date: "2026-12-15", meal: "lunch", dish: "Dal" }],
    });
    expect(asked).toEqual([["admin_day_dishes", { p_date: "2026-12-14" }], ["admin_day_dishes", { p_date: "2026-12-15" }]]);
    await expect(loadPlanned(read({ message: "secret" }), ["2026-12-14"])).rejects.toThrow("Could not read planned dishes");
  });

  it("shows our own refusals and hides anything else", () => {
    expect(plainError({ message: "that sign-in name is already taken" })).toBe("That sign-in name is already taken");
    expect(plainError({ message: "clash: cook_busy" })).toBe("That cook already has a home at that time, or keeps the time for a paused home");
    expect(plainError({ message: "duplicate key value violates unique constraint users_pkey" })).toBe("That did not save. Try again.");
  });
});

describe("Add a cook (AC-ADM-19)", () => {
  const port = (over: Partial<AccountPort> = {}) => {
    const calls: string[] = [];
    const p: AccountPort = {
      async create() { calls.push("create"); return { id: "new" }; },
      async makeCook() { calls.push("makeCook"); },
      async setPin() { calls.push("setPin"); return null; },
      async saveProfile() { calls.push("saveProfile"); },
      async remove() { calls.push("remove"); },
      ...over,
    };
    return { p, calls };
  };
  const input = { name: " Pooja Nair ", phone: "+91 99123 45678", pin: "4271", area: "Kothrud", languages: ["Marathi"], skills: [], specialDishes: [] };

  it("creates the account, the cook role, the PIN and the profile", async () => {
    const { p, calls } = port();
    expect(await addCookAccount(p, input)).toEqual({ ok: true, cookId: "new", pin: "4271" });
    expect(calls).toEqual(["create", "makeCook", "setPin", "saveProfile"]);
  });

  it("takes the account back when the PIN or name is refused", async () => {
    const { p, calls } = port({ async setPin() { return "that sign-in name is already taken"; } });
    expect(await addCookAccount(p, input)).toEqual({ ok: false, error: "That sign-in name is already taken" });
    expect(calls).toContain("remove");
  });

  it("checks the name, PIN and phone before creating anything", async () => {
    const { p, calls } = port();
    expect(await addCookAccount(p, { ...input, name: " " })).toEqual({ ok: false, error: "Enter the cook's name" });
    expect(await addCookAccount(p, { ...input, pin: "1234" })).toEqual({ ok: false, error: "Choose a PIN that is not easy to guess" });
    expect(await addCookAccount(p, { ...input, phone: "12" })).toEqual({ ok: false, error: "Check the phone number" });
    expect(calls).toEqual([]);
  });
});

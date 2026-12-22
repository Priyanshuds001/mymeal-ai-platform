import { describe, expect, it } from "vitest";
import { savedLine, throughCopy, usable, withWaiting, type DayCopy } from "./offline";
import type { Pending } from "./outbox";

const copy: DayCopy = { cookId: "c1", day: "2026-12-22", at: "2026-12-22T04:00:00Z", values: { today: { visits: 1 } } };
function memory(start: DayCopy | null = null) {
  let now = start;
  return { read: async () => now, write: async (c: DayCopy | null) => void (now = c), now: () => now };
}
const who = { cookId: "c1", day: "2026-12-22", at: "2026-12-22T05:00:00Z" };

describe("AC-OFF-01 to 03, the saved copy of the day", () => {
  it("keeps what was read, and gives it back with its time when there is no connection", async () => {
    const store = memory();
    await throughCopy(store, "today", who, async () => ({ ok: true, data: { visits: 2 } }));
    const r = await throughCopy(store, "today", who, async () => ({ ok: false, offline: true, message: "no network" }));
    expect(r).toEqual({ ok: true, data: { visits: 2 }, savedAt: who.at });
  });
  it("is never shown to another cook or on another day, and an old one is deleted", async () => {
    expect(usable(copy, "c2", "2026-12-22")).toBeNull();
    const store = memory(copy);
    const r = await throughCopy(store, "today", { ...who, day: "2026-12-23" }, async () => ({ ok: false, offline: true, message: "no network" }));
    expect(r.ok).toBe(false);
    expect(store.now()).toBeNull();
  });
  it("drops a value the server now refuses", async () => {
    const store = memory(copy);
    await throughCopy(store, "today", who, async () => ({ ok: false, refused: true, message: "Not yours." }));
    expect(store.now()?.values.today).toBeUndefined();
  });
  it("keeps the other values when one is read again", async () => {
    const store = memory(copy);
    await throughCopy(store, "visit:m1", who, async () => ({ ok: true, data: 1 }));
    expect(Object.keys(store.now()!.values).sort()).toEqual(["today", "visit:m1"]);
  });
});

describe("AC-OFF-03, when the copy was read", () => {
  it("is shown in India time", () => {
    expect(savedLine("2026-12-22T14:00:00Z")).toBe("Saved copy from 7:30 pm.");
    expect(savedLine("2026-12-22T18:35:00Z")).toBe("Saved copy from 12:05 am.");
  });
});

describe("AC-OFF-04, what is waiting shows on screen", () => {
  const p = (kind: Pending["kind"], failed?: string): Pending => ({ clientId: `${kind}-m1`, mealId: "m1", cookId: "c1", label: "Lunch", payload: {}, kind, failed });
  const meal = { mealId: "m1", status: "scheduled", logged: false };
  it("moves a meal forward for each waiting action, in order", () => {
    expect(withWaiting(meal, [p("start")])).toMatchObject({ status: "preparing", logged: false });
    expect(withWaiting(meal, [p("start"), p(undefined)])).toMatchObject({ status: "preparing", logged: true });
    expect(withWaiting(meal, [p("start"), p(undefined), p("served")])).toMatchObject({ status: "served", logged: true });
  });
  it("ignores a refused action and other meals", () => {
    expect(withWaiting(meal, [p("start", "Too late.")])).toEqual(meal);
    expect(withWaiting({ ...meal, mealId: "m2" }, [p("served")])).toMatchObject({ status: "scheduled" });
  });
});

import { describe, expect, it } from "vitest";
import { planContextFrom } from "./context-from-client";
import type { PlanDb } from "./supabase-port";

type Row = Record<string, unknown>;
type Call = { table: string; where?: Record<string, string | string[]>; order?: { column: string; ascending: boolean } };

function fakeDb(tables: Record<string, Row[]>) {
  const calls: Call[] = [];
  const db: PlanDb = {
    async rpc() {
      return { data: null, error: null };
    },
    async select(table, where, order) {
      calls.push({ table, where, order });
      return { data: tables[table] ?? [], error: null };
    },
    async insert() {
      return { data: [], error: null };
    },
  };
  return { db, calls };
}

const offerSwaps = async () => ({ ok: false as const, error: "save_failed" as const });

describe("the plan the person is looking at (AC-NAT-07)", () => {
  it("has no household and no plan for someone who has not started", async () => {
    const { db, calls } = fakeDb({ households: [] });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps });
    expect(ctx.householdId).toBeNull();
    expect(ctx.planId).toBeNull();
    expect(ctx.loaded).toBeNull();
    expect(ctx.pauses).toEqual([]);
    expect(calls[0]).toMatchObject({ table: "households", where: { owner_id: "u1" } });
    expect(calls.some((c) => c.table === "meal_plans")).toBe(false);
  });

  it("has a household but no plan yet", async () => {
    const { db } = fakeDb({ households: [{ id: "h1" }], meal_plans: [], service_pauses: [] });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps });
    expect(ctx.householdId).toBe("h1");
    expect(ctx.planId).toBeNull();
    expect(ctx.loaded).toBeNull();
  });

  it("asks only for plans that have left draft, newest first, and takes the first", async () => {
    const { db, calls } = fakeDb({
      households: [{ id: "h1" }],
      meal_plans: [{ id: "new", status: "confirmed" }, { id: "old", status: "validated" }],
      service_pauses: [],
    });
    await planContextFrom({ db, userId: "u1", offerSwaps }).catch(() => undefined);
    const q = calls.find((c) => c.table === "meal_plans")!;
    expect(q.where).toEqual({ household_id: "h1", status: ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"] });
    expect(q.order).toEqual({ column: "created_at", ascending: false });
    expect(q.where?.status).not.toContain("draft");
    expect(q.where?.status).not.toContain("rejected");
  });

  it("takes the newest plan by default, even when an older one is running today", async () => {
    const { db } = fakeDb({
      households: [{ id: "h1" }],
      meal_plans: [{ id: "next", status: "validated", start_date: "2999-01-01", end_date: "2999-01-07" }, { id: "running", status: "in_progress", start_date: "2000-01-01", end_date: "2999-12-31" }],
      service_pauses: [],
    });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps });
    expect(ctx.planId).toBe("next");
  });

  it("with which: current, takes the plan running today, not next week's", async () => {
    const { db } = fakeDb({
      households: [{ id: "h1" }],
      meal_plans: [{ id: "next", status: "validated", start_date: "2999-01-01", end_date: "2999-01-07" }, { id: "running", status: "in_progress", start_date: "2000-01-01", end_date: "2999-12-31" }],
      service_pauses: [],
    });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps, which: "current" }).catch(() => undefined);
    expect(ctx?.planId).toBe("running");
  });

  it("with which: current and nothing running, falls back to the newest plan", async () => {
    const { db } = fakeDb({
      households: [{ id: "h1" }],
      meal_plans: [{ id: "next", status: "validated", start_date: "2999-01-01", end_date: "2999-01-07" }],
      service_pauses: [],
    });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps, which: "current" }).catch(() => undefined);
    expect(ctx?.planId).toBe("next");
  });

  it("with a plan id, takes that plan; an id that is not this household's open plans is ignored", async () => {
    const tables = {
      households: [{ id: "h1" }],
      meal_plans: [{ id: "next", status: "validated", start_date: "2999-01-01", end_date: "2999-01-07" }, { id: "running", status: "in_progress", start_date: "2000-01-01", end_date: "2999-12-31" }],
      service_pauses: [],
    };
    const named = await planContextFrom({ db: fakeDb(tables).db, userId: "u1", offerSwaps, planId: "running" });
    expect(named.planId).toBe("running");
    const stranger = await planContextFrom({ db: fakeDb(tables).db, userId: "u1", offerSwaps, planId: "someone-elses" });
    expect(stranger.planId).toBe("next");
  });

  it("gives the actions and a clock", async () => {
    const { db } = fakeDb({ households: [] });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps });
    expect(typeof ctx.actions.confirm).toBe("function");
    expect(ctx.now()).toBeInstanceOf(Date);
  });
});

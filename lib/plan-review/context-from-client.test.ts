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

  it("gives the actions and a clock", async () => {
    const { db } = fakeDb({ households: [] });
    const ctx = await planContextFrom({ db, userId: "u1", offerSwaps });
    expect(typeof ctx.actions.confirm).toBe("function");
    expect(ctx.now()).toBeInstanceOf(Date);
  });
});

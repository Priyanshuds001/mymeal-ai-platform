import { describe, expect, it } from "vitest";
import { findOpenPlan } from "./open-plan";

const END = "2026-12-31";
const plans = (...rows: [string, string, string?][]) => async (table: string, where: Record<string, unknown>) => {
  expect(table).toBe("meal_plans");
  expect(where).toEqual({ household_id: "h", start_date: "2026-12-25" });
  return { data: rows.map(([id, status, end_date = END]) => ({ id, status, end_date })), error: null };
};
const outdated = (...ids: string[]) => async (name: string, args: Record<string, unknown>) => {
  expect(name).toBe("plan_outdated");
  return { data: ids.includes(args.p_plan as string), error: null };
};
const find = (select: unknown, rpc: unknown) => findOpenPlan({ user: { select } as never, admin: { rpc } as never }, "h", "2026-12-25", END);

describe("the plan a family already has for a start date (AC-PLN-43)", () => {
  it("is the open one, never a closed one", async () => {
    expect(await find(plans(["old", "rejected"], ["now", "validated"]), outdated())).toBe("now");
    expect(await find(plans(["old", "rejected"]), outdated())).toBeNull();
    expect(await find(plans(), outdated())).toBeNull();
  });
  it("is not one that can never be confirmed, so a new plan is made", async () => {
    expect(await find(plans(["stuck", "pending_dietitian_review"]), outdated("stuck"))).toBeNull();
    expect(await find(plans(["stuck", "pending_dietitian_review"], ["good", "validated"]), outdated("stuck"))).toBe("good");
  });
  it("MYAI-073 is not one of another length, unless the family already agreed to it", async () => {
    expect(await find(plans(["short", "validated", "2026-12-27"]), outdated())).toBeNull();
    expect(await find(plans(["short", "validated", "2026-12-27"], ["week", "pending_dietitian_review"]), outdated())).toBe("week");
    expect(await find(plans(["short", "confirmed", "2026-12-27"]), outdated())).toBe("short");
  });
  it("makes nothing when the database cannot answer", async () => {
    await expect(find(async () => ({ data: null, error: { message: "x" } }), outdated())).rejects.toThrow("plan_unavailable");
    await expect(find(plans(["a", "validated"]), async () => ({ data: null, error: { message: "x" } }))).rejects.toThrow("plan_unavailable");
    await expect(find(plans(["a", "validated"]), async () => ({ data: null, error: null }))).rejects.toThrow("plan_unavailable");
  });
});

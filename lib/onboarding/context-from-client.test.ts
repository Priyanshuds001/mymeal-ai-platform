import { describe, expect, it } from "vitest";
import { onboardingFrom, saveRefusal } from "./context-from-client";

type Call = { fn: string; args: Record<string, unknown> };

function client(result: { data: unknown; error: { message: string } | null }) {
  const calls: Call[] = [];
  return {
    calls,
    // only the two methods the wrapper needs
    from: () => {
      throw new Error("not used");
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return result;
    },
  };
}

describe("the household of the person using the app (AC-NAT-07, 09)", () => {
  it("starts or finds the household with start_household and returns its ids", async () => {
    const c = client({ data: { household_id: "h1", holder_id: "p1" }, error: null });
    const ctx = await onboardingFrom(c as never);
    expect(c.calls).toEqual([{ fn: "start_household", args: { p_name: "My home" } }]);
    expect(ctx.householdId).toBe("h1");
    expect(ctx.holderId).toBe("p1");
    expect(typeof ctx.finish).toBe("function");
    expect(ctx.today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("refuses when the database gives an error", async () => {
    const c = client({ data: null, error: { message: "boom" } });
    await expect(onboardingFrom(c as never)).rejects.toThrow("onboarding_unavailable");
  });

  it("refuses when the answer has no ids", async () => {
    await expect(onboardingFrom(client({ data: {}, error: null }) as never)).rejects.toThrow("onboarding_unavailable");
    await expect(onboardingFrom(client({ data: { household_id: "h1" }, error: null }) as never)).rejects.toThrow("onboarding_unavailable");
  });

  it("flushes nothing when nothing was saved, and makes no second database call", async () => {
    const c = client({ data: { household_id: "h1", holder_id: "p1" }, error: null });
    const ctx = await onboardingFrom(c as never);
    const r = await ctx.finish();
    expect(r.ok).toBe(true);
    expect(c.calls.filter((x) => x.fn === "save_household_answers")).toHaveLength(0);
  });
});

describe("plain words for a refused save", () => {
  it("never shows the database's own text", () => {
    expect(saveRefusal({ ok: false, error: "stale" })).toMatch(/another window/);
    expect(saveRefusal({ ok: false, error: "no_consent" })).toMatch(/permission/);
    expect(saveRefusal({ ok: false, error: "save_failed" })).toMatch(/Nothing was changed/);
  });
});

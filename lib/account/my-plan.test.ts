import { describe, expect, it } from "vitest";
import { canRequestChange, cookCardFor, decisionLine, planName, validateChangeReason } from "./my-plan";

describe("plan name (AC-ACC-08)", () => {
  it("is chosen from the one goal everyone shares", () => {
    expect(planName(["lose", "lose"])).toBe("Lean and Green");
    expect(planName(["maintain"])).toBe("Balanced Plate");
  });
  it("is the household plan when goals differ or there are none", () => {
    expect(planName(["lose", "gain"])).toBe("Household plan");
    expect(planName([])).toBe("Household plan");
    expect(planName(["unknown"])).toBe("Household plan");
  });
});

describe("asking for a different cook (AC-ACC-09)", () => {
  it("needs a reason of 10 to 500 characters after trimming", () => {
    expect(validateChangeReason("short").ok).toBe(false);
    expect(validateChangeReason("   too short  ").ok).toBe(false);
    expect(validateChangeReason("x".repeat(501)).ok).toBe(false);
    expect(validateChangeReason("  The cook is often late.  ")).toEqual({ ok: true, reason: "The cook is often late." });
  });
  it("allows one open request at a time", () => {
    expect(canRequestChange([])).toEqual({ ok: true });
    expect(canRequestChange([{ status: "declined" }, { status: "approved" }])).toEqual({ ok: true });
    const r = canRequestChange([{ status: "open" }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe("You already have a request open");
  });
  it("says what the team decided in plain words", () => {
    expect(decisionLine("open")).toMatch(/looking at/i);
    expect(decisionLine("approved")).toBe("We are finding you a new cook.");
    expect(decisionLine("declined")).toMatch(/keep your cook/i);
  });
});

describe("the cook card (AC-ACC-07)", () => {
  it("shows the cook only after they accepted", () => {
    expect(cookCardFor(null)).toEqual({ kind: "assigning", text: "Our team is assigning your cook." });
    expect(cookCardFor({ status: "requested", cookName: "Sunita" })).toEqual({ kind: "assigning", text: "Our team is assigning your cook." });
    expect(cookCardFor({ status: "accepted", cookName: "Sunita" })).toEqual({ kind: "assigned", name: "Sunita" });
    expect(cookCardFor({ status: "active", cookName: "Sunita" })).toEqual({ kind: "assigned", name: "Sunita" });
  });
  it("never shows a name that is missing", () => {
    expect(cookCardFor({ status: "active", cookName: null }).kind).toBe("assigning");
  });
});

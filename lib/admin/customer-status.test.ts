import { describe, expect, it } from "vitest";
import { customerStatus } from "./customer-status";
import { plainError } from "./screens/port";

const of = (over: object) => customerStatus({ status: null, trialEnds: null, cooks: [], deleted: false, ...over }, "2026-12-25").label;

describe("customerStatus (AC-ADM-38)", () => {
  it("says a deleted home was deleted, whatever it had before", () => {
    expect(of({ deleted: true })).toBe("Deleted");
    expect(of({ deleted: true, status: "cancelled" })).toBe("Deleted");
  });
  it("keeps the other states", () => {
    expect(of({})).toBe("No plan");
    expect(of({ status: "pending_payment" })).toBe("Payment pending");
    expect(of({ status: "paused" })).toBe("Paused");
    expect(of({ status: "cancelled", trialEnds: "2026-12-30" })).toBe("Cancelled");
    expect(of({ status: "expired" })).toBe("Expired");
    expect(of({ status: "active", trialEnds: "2026-12-25" })).toBe("Trial");
    expect(of({ status: "active" })).toBe("Needs a cook");
    expect(of({ status: "active", cooks: ["A"] })).toBe("Active");
  });
  it("tells staff why a deleted home cannot get a cook", () => {
    expect(plainError({ message: "this home was deleted, so it cannot get a cook" })).toBe("This home was deleted, so it cannot get a cook");
  });
});

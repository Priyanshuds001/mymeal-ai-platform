import { describe, expect, it } from "vitest";
import { nativeGate } from "./native-guard";
import type { SessionUser } from "./types";

const user = (role: SessionUser["role"], active = true): SessionUser => ({ role, adminRole: role === "admin" ? "operations" : null, active });

describe("which screen a phone shows (AC-NAT-05, 06)", () => {
  it("waits while the stored session is still being read", () => {
    expect(nativeGate(undefined, "customer")).toBe("loading");
  });

  it("sends a signed-out person to sign-in", () => {
    expect(nativeGate(null, "customer")).toBe("sign_in");
    expect(nativeGate(null, "cook")).toBe("sign_in");
  });

  it("sends a switched-off person to sign-in", () => {
    expect(nativeGate(user("customer", false), "customer")).toBe("sign_in");
  });

  it("lets a customer into the customer app and a cook into the cook app", () => {
    expect(nativeGate(user("customer"), "customer")).toBe("allowed");
    expect(nativeGate(user("cook"), "cook")).toBe("allowed");
  });

  it("tells a signed-in person in the other app that it is the wrong app", () => {
    expect(nativeGate(user("cook"), "customer")).toBe("wrong_app");
    expect(nativeGate(user("customer"), "cook")).toBe("wrong_app");
    expect(nativeGate(user("admin"), "customer")).toBe("wrong_app");
    expect(nativeGate(user("dietitian"), "cook")).toBe("wrong_app");
  });
});

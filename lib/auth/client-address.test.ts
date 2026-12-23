import { describe, expect, it } from "vitest";
import { clientAddress } from "./client-address";

describe("the caller's address", () => {
  it("is the host's, whatever the caller claims", () => {
    expect(clientAddress(new Headers({ "x-nf-client-connection-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.5");
    expect(clientAddress(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientAddress(new Headers())).toBe("local");
  });
});

import { describe, expect, it } from "vitest";
import { readWho } from "./who";

const row = { role: "customer", admin_role: null, active: true };
const who = (auth: object, users: object = { data: row, error: null }) => readWho(async () => auth as never, async () => users as never);
const signedIn = { data: { user: { id: "u1" } }, error: null };
const failed = (name: string, status?: number) => ({ data: { user: null }, error: { name, status } });

describe("MYAI-067 who is signed in, and when that cannot be told", () => {
  it("is the person, or nobody when the server says so", async () => {
    expect(await who(signedIn)).toEqual({ role: "customer", adminRole: null, active: true });
    expect(await who(failed("AuthSessionMissingError", 400))).toBeNull();
    expect(await who(failed("AuthApiError", 401))).toBeNull();
    expect(await who(failed("AuthApiError", 403))).toBeNull();
    expect(await who(signedIn, { data: null, error: null })).toBeNull();
  });
  it("is unknown, not signed out, with no network or a server fault", async () => {
    expect(await who(failed("AuthRetryableFetchError", 0))).toBe("unreachable");
    expect(await who(failed("AuthRetryableFetchError"))).toBe("unreachable");
    expect(await who(failed("AuthApiError", 500))).toBe("unreachable");
    expect(await who(failed("AuthApiError", 429))).toBe("unreachable");
    expect(await who(signedIn, { data: null, error: { message: "Failed to fetch" } })).toBe("unreachable");
    expect(await readWho(async () => { throw new Error("network"); }, async () => ({ data: row, error: null }) as never)).toBe("unreachable");
  });
});

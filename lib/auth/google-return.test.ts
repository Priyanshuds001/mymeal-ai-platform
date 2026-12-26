import { describe, expect, it, vi } from "vitest";
import { googleMessage, googleSwitchedOn, oncePerCode, paramsFromUrl, readGoogleReturn } from "./google-return";

const read = (url: string) => readGoogleReturn(paramsFromUrl(url));

describe("coming back from Google (AC-AUTH-34)", () => {
  it("reads the one-time code", () => {
    expect(read("mymeal://auth-callback?code=abc-123")).toEqual({ kind: "code", code: "abc-123" });
    expect(read("mymeal://auth-callback?code=abc#")).toEqual({ kind: "code", code: "abc" });
  });
  it("treats saying no as cancelled, and anything else as failed", () => {
    expect(read("mymeal://auth-callback?error=access_denied&error_description=x")).toEqual({ kind: "cancelled" });
    expect(read("mymeal://auth-callback#error=server_error")).toEqual({ kind: "failed" });
    expect(read("mymeal://auth-callback")).toEqual({ kind: "failed" });
  });
  it("uses a code once, however many times the return arrives", async () => {
    const work = vi.fn(async (code: string) => `done ${code}`);
    const finish = oncePerCode(work);
    expect(await Promise.all([finish("a"), finish("a")])).toEqual(["done a", "done a"]);
    expect(work).toHaveBeenCalledTimes(1);
    await finish("b");
    expect(work).toHaveBeenCalledTimes(2);
  });
  it("shows its own words for a reason, never text from the link", () => {
    expect(googleMessage("different_app")).toBe("This Google account is registered for a different app.");
    for (const r of ["Call this number", "toString", undefined, ["failed"]]) expect(googleMessage(r)).toBeNull();
  });
  it("shows the button only when Supabase says Google is on", () => {
    expect(googleSwitchedOn({ external: { google: true } })).toBe(true);
    for (const s of [{ external: { google: false } }, { external: {} }, {}, null]) expect(googleSwitchedOn(s)).toBe(false);
  });
});

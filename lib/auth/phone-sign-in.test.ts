import { describe, expect, it } from "vitest";
import { outcomeFromReply } from "./phone-reply";
import { SmsNotEnabled, askForCode, checkCode, codeErrorKind } from "./phone-sign-in";
import type { CodeProvider } from "./ports";
import { FakeCodeProvider, fakeClock, memoryThrottle } from "./test-helpers";

const NUMBER = "98765 43210";

function setup() {
  const clock = fakeClock();
  const provider = new FakeCodeProvider(clock.now);
  const signedOut: number[] = [];
  const session = {
    tokens: () => ({ accessToken: "access", refreshToken: "refresh" }),
    end: async () => void signedOut.push(1),
  };
  return { provider, signedOut, deps: { provider, throttle: memoryThrottle(clock.now), session } };
}

const broken = (error: Error): CodeProvider => ({
  sendCode: async () => {
    throw error;
  },
  verifyCode: async () => ({ ok: false }),
});

describe("asking for a code (AC-AUTH-01, 02, 04)", () => {
  it("sends a code to a valid number", async () => {
    const { deps, provider } = setup();
    expect(await askForCode(deps, { phone: NUMBER }, "1.2.3.4")).toEqual({ status: "sent" });
    expect(provider.sent).toEqual(["+919876543210"]);
  });

  it("sends nothing for a bad number or a bad body", async () => {
    const { deps, provider } = setup();
    expect(await askForCode(deps, { phone: "12345" }, "ip")).toEqual({ status: "invalid_number" });
    expect(await askForCode(deps, null, "ip")).toEqual({ status: "invalid_number" });
    expect(provider.sent).toEqual([]);
  });

  it("refuses the fourth request in ten minutes, with a wait", async () => {
    const { deps, provider } = setup();
    for (let i = 0; i < 3; i++) await askForCode(deps, { phone: NUMBER }, "ip");
    const r = await askForCode(deps, { phone: NUMBER }, "ip");
    expect(r.status).toBe("too_many_requests");
    expect("retryAfterSec" in r && r.retryAfterSec).toBeGreaterThan(0);
    expect(provider.sent).toHaveLength(3);
  });

  it("says plainly when codes are not switched on", async () => {
    const { deps } = setup();
    expect(await askForCode({ ...deps, provider: broken(new SmsNotEnabled()) }, { phone: NUMBER }, "ip")).toEqual({ status: "not_enabled" });
  });

  it("answers failed, not sent, when the provider breaks", async () => {
    const { deps } = setup();
    expect(await askForCode({ ...deps, provider: broken(new Error("gateway down")) }, { phone: NUMBER }, "ip")).toEqual({ status: "failed" });
  });
});

describe("checking a code (AC-AUTH-03, 05, 11)", () => {
  it("signs in with the right code and returns the session", async () => {
    const { deps, provider } = setup();
    await askForCode(deps, { phone: NUMBER }, "ip");
    expect(await checkCode(deps, { phone: NUMBER, code: provider.code })).toEqual({ status: "ok", accessToken: "access", refreshToken: "refresh" });
  });

  it("locks after five wrong codes", async () => {
    const { deps } = setup();
    await askForCode(deps, { phone: NUMBER }, "ip");
    for (let i = 0; i < 5; i++) expect((await checkCode(deps, { phone: NUMBER, code: "000000" })).status).toBe("code_wrong");
    expect((await checkCode(deps, { phone: NUMBER, code: "123456" })).status).toBe("locked");
  });

  it("gives no session to a number registered for another app, and ends it", async () => {
    const { deps, provider, signedOut } = setup();
    provider.addUser("+919876543210", "cook");
    await askForCode(deps, { phone: NUMBER }, "ip");
    expect(await checkCode(deps, { phone: NUMBER, code: provider.code })).toEqual({ status: "different_app" });
    expect(signedOut).toHaveLength(1);
  });

  it("gives no session to a switched-off account", async () => {
    const { deps, provider, signedOut } = setup();
    provider.addUser("+919876543210", "customer", false);
    await askForCode(deps, { phone: NUMBER }, "ip");
    expect(await checkCode(deps, { phone: NUMBER, code: provider.code })).toEqual({ status: "inactive" });
    expect(signedOut).toHaveLength(1);
  });
});

describe("what Supabase's errors mean", () => {
  it("tells off, wrong and broken apart", () => {
    expect(codeErrorKind({ code: "phone_provider_disabled", status: 400 })).toBe("off");
    expect(codeErrorKind({ code: "otp_disabled", status: 422 })).toBe("off");
    expect(codeErrorKind({ code: "otp_expired", status: 403 })).toBe("wrong");
    expect(codeErrorKind({ code: "sms_send_failed", status: 422 })).toBe("broken");
    expect(codeErrorKind({ status: 500 })).toBe("broken");
  });
});

describe("what the app shows", () => {
  it("reads each reply from the server", () => {
    expect(outcomeFromReply({ status: "sent" })).toEqual({ ok: true });
    expect(outcomeFromReply({ status: "locked", retryAfterSec: 60 })).toEqual({ ok: false, reason: "locked", retryAfterSec: 60 });
    expect(outcomeFromReply({ status: "different_app" })).toEqual({ ok: false, reason: "different_app" });
    expect(outcomeFromReply({ status: "nonsense" })).toEqual({ ok: false, reason: "failed" });
    expect(outcomeFromReply(null)).toEqual({ ok: false, reason: "failed" });
  });
});

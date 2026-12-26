import { afterEach, describe, expect, it, vi } from "vitest";
import { askPhoneRoute, outcomeFromReply, outcomeMessage, tokensFromReply } from "./phone-reply";
import { AskedTooSoon, CodeNotSent, SmsNotEnabled, askForCode, checkCode, codeErrorKind, sendErrorKind } from "./phone-sign-in";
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

describe("the cook app uses the same limits (AC-AUTH-33)", () => {
  it("lets a cook in, and a customer who comes to apply, but no staff", async () => {
    for (const [role, status] of [["cook", "ok"], ["customer", "ok"], ["admin", "different_app"], ["dietitian", "different_app"]] as const) {
      const { deps, provider } = setup();
      provider.addUser("+919876543210", role);
      await askForCode(deps, { app: "cook", phone: NUMBER }, "ip");
      expect((await checkCode(deps, { app: "cook", phone: NUMBER, code: provider.code })).status).toBe(status);
    }
  });

  it("counts requests from both apps together, and still refuses a switched-off cook", async () => {
    const { deps, provider } = setup();
    provider.addUser("+919876543210", "cook", false);
    await askForCode(deps, { app: "cook", phone: NUMBER }, "ip");
    expect(await checkCode(deps, { app: "cook", phone: NUMBER, code: provider.code })).toEqual({ status: "inactive" });
    await askForCode(deps, { phone: NUMBER }, "ip");
    await askForCode(deps, { app: "cook", phone: NUMBER }, "ip");
    expect((await askForCode(deps, { app: "cook", phone: NUMBER }, "ip")).status).toBe("too_many_requests");
  });
});

describe("a text that was not sent (AC-AUTH-32)", () => {
  it("says to wait a minute, or that it could not be sent, and never blames the internet", async () => {
    const { deps } = setup();
    expect(await askForCode({ ...deps, provider: broken(new AskedTooSoon()) }, { phone: NUMBER }, "ip")).toEqual({ status: "too_many_requests", retryAfterSec: 60 });
    expect(await askForCode({ ...deps, provider: broken(new CodeNotSent()) }, { phone: NUMBER }, "ip")).toEqual({ status: "not_sent" });
    expect(outcomeMessage({ ok: false, reason: "not_sent" })).toBe("We could not send the code just now. Try again in a few minutes.");
    expect(outcomeMessage({ ok: false, reason: "too_many_requests", retryAfterSec: 60 })).toContain("1 minute.");
  });

  it("tells asking too soon from the project's limit and a gateway fault", () => {
    const code = "over_sms_send_rate_limit";
    expect(sendErrorKind({ code, status: 429, message: "For security purposes, you can only request this after 41 seconds." })).toBe("too_soon");
    expect(sendErrorKind({ code, status: 429, message: "SMS rate limit exceeded" })).toBe("not_sent");
    expect(sendErrorKind({ code: "sms_send_failed", status: 422, message: "Error sending" })).toBe("not_sent");
    expect(sendErrorKind({ code: "phone_provider_disabled", status: 400 })).toBe("off");
  });
});

describe("what the phone sends and keeps", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("asks the website, and answers null when it is not reached", async () => {
    const fetched = vi.fn(async () => Response.json({ status: "sent" }));
    vi.stubGlobal("fetch", fetched);
    expect(await askPhoneRoute("https://site.test/", { action: "send" })).toEqual({ status: "sent" });
    expect(fetched).toHaveBeenCalledWith("https://site.test/api/auth/phone", expect.objectContaining({ method: "POST" }));
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    expect(await askPhoneRoute("https://site.test", {})).toBeNull();
    expect(await askPhoneRoute(undefined, {})).toBeNull();
  });
  it("gives up after 20 seconds with no answer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_: string, o: RequestInit) => new Promise((_ok, no) => o.signal?.addEventListener("abort", () => no(new Error("aborted")))));
    const asked = askPhoneRoute("https://site.test", {});
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await asked).toBeNull();
    vi.useRealTimers();
  });
  it("takes a session only when both parts are there", () => {
    expect(tokensFromReply({ accessToken: "a", refreshToken: "r" })).toEqual({ access_token: "a", refresh_token: "r" });
    expect(tokensFromReply({ accessToken: "a" })).toBeNull();
    expect(tokensFromReply(null)).toBeNull();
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

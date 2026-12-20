import { beforeEach, describe, expect, it } from "vitest";
import { createAuthService } from "./service";
import { FakeCodeProvider, fakeClock, memoryThrottle } from "./test-helpers";

const PHONE = "+919876543210";
const RAW = "98765 43210";
const MIN = 60_000;

let clock: ReturnType<typeof fakeClock>;
let provider: FakeCodeProvider;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  clock = fakeClock();
  provider = new FakeCodeProvider(clock.now);
  auth = createAuthService({ provider, throttle: memoryThrottle(clock.now), now: clock.now });
});

describe("asking for a code (AC-AUTH-01, 02, 04)", () => {
  it("AC-AUTH-01 sends nothing for a number that is not an Indian mobile", async () => {
    expect(await auth.requestCode("12345", "customer")).toEqual({ ok: false, reason: "invalid_number" });
    expect(provider.sent).toEqual([]);
  });

  it("sends one code to the normalised number", async () => {
    expect(await auth.requestCode(RAW, "customer")).toEqual({ ok: true });
    expect(provider.sent).toEqual([PHONE]);
  });

  it("AC-AUTH-02 answers the same for a known number, a number of another role, and a new one", async () => {
    provider.addUser("+919111111111", "customer");
    provider.addUser("+919222222222", "admin");
    const answers = [];
    for (const raw of ["9111111111", "9222222222", "9333333333"]) answers.push(await auth.requestCode(raw, "cook"));
    expect(answers).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
  });

  it("AC-AUTH-04 allows 3 requests in 10 minutes, refuses the 4th without sending, then allows again", async () => {
    for (let i = 0; i < 3; i++) expect((await auth.requestCode(RAW, "customer")).ok).toBe(true);
    const fourth = await auth.requestCode(RAW, "customer");
    expect(fourth).toMatchObject({ ok: false, reason: "too_many_requests" });
    if (!fourth.ok && fourth.reason === "too_many_requests") expect(fourth.retryAfterSec).toBeGreaterThan(0);
    expect(provider.sent).toHaveLength(3);
    clock.advance(10 * MIN + 1);
    expect((await auth.requestCode(RAW, "customer")).ok).toBe(true);
  });

  it("AC-AUTH-04 allows 10 requests a day, then refuses", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await auth.requestCode(RAW, "customer")).ok).toBe(true);
      clock.advance(5 * MIN);
    }
    expect(await auth.requestCode(RAW, "customer")).toMatchObject({ ok: false, reason: "too_many_requests" });
    expect(provider.sent).toHaveLength(10);
  });

  it("AC-AUTH-04 limits one caller address across many numbers", async () => {
    for (let i = 0; i < 20; i++) expect((await auth.requestCode(`98765432${String(i).padStart(2, "0")}`, "customer", "10.0.0.1")).ok).toBe(true);
    expect(await auth.requestCode("9000000000", "customer", "10.0.0.1")).toMatchObject({ ok: false, reason: "too_many_requests" });
    expect((await auth.requestCode("9000000000", "customer", "10.0.0.2")).ok).toBe(true);
  });
});

describe("checking a code (AC-AUTH-03, 05)", () => {
  beforeEach(async () => {
    await auth.requestCode(RAW, "customer");
  });

  it("signs in a new customer with the right code", async () => {
    const r = await auth.verifyCode(RAW, provider.code, "customer");
    expect(r).toMatchObject({ ok: true, user: { role: "customer", created: true } });
  });

  it("AC-AUTH-03 a code that is not 6 digits is refused without asking the provider", async () => {
    for (const code of ["12345", "1234567", "12345a", ""]) expect(await auth.verifyCode(RAW, code, "customer")).toEqual({ ok: false, reason: "code_wrong" });
    expect(provider.verifyCalls).toBe(0);
  });

  it("AC-AUTH-03 a wrong, reused or expired code gives the same answer", async () => {
    expect(await auth.verifyCode(RAW, "000000", "customer")).toEqual({ ok: false, reason: "code_wrong" });
    expect((await auth.verifyCode(RAW, provider.code, "customer")).ok).toBe(true);
    expect(await auth.verifyCode(RAW, provider.code, "customer")).toEqual({ ok: false, reason: "code_wrong" });
    await auth.requestCode(RAW, "customer");
    clock.advance(10 * MIN + 1);
    expect(await auth.verifyCode(RAW, provider.code, "customer")).toEqual({ ok: false, reason: "code_wrong" });
  });

  it("AC-AUTH-05 five wrong codes lock the number for 15 minutes, even for the right code", async () => {
    for (let i = 0; i < 5; i++) expect(await auth.verifyCode(RAW, "000000", "customer")).toEqual({ ok: false, reason: "code_wrong" });
    const locked = await auth.verifyCode(RAW, provider.code, "customer");
    expect(locked).toMatchObject({ ok: false, reason: "locked" });
    if (!locked.ok && locked.reason === "locked") expect(locked.retryAfterSec).toBeGreaterThan(14 * 60);
    clock.advance(15 * MIN - 1000);
    expect(await auth.verifyCode(RAW, provider.code, "customer")).toMatchObject({ ok: false, reason: "locked" });
    clock.advance(2000);
    await auth.requestCode(RAW, "customer");
    expect((await auth.verifyCode(RAW, provider.code, "customer")).ok).toBe(true);
  });

  it("AC-AUTH-05 attempts made while locked are not counted, so they cannot extend the lock", async () => {
    for (let i = 0; i < 5; i++) await auth.verifyCode(RAW, "000000", "customer");
    const calls = provider.verifyCalls;
    for (let i = 0; i < 10; i++) await auth.verifyCode(RAW, "000000", "customer");
    expect(provider.verifyCalls).toBe(calls);
    clock.advance(15 * MIN + 1000);
    await auth.requestCode(RAW, "customer");
    expect((await auth.verifyCode(RAW, provider.code, "customer")).ok).toBe(true);
  });

  it("a right code clears the count of wrong ones", async () => {
    for (let i = 0; i < 4; i++) await auth.verifyCode(RAW, "000000", "customer");
    expect((await auth.verifyCode(RAW, provider.code, "customer")).ok).toBe(true);
    await auth.requestCode(RAW, "customer");
    for (let i = 0; i < 4; i++) expect(await auth.verifyCode(RAW, "000000", "customer")).toEqual({ ok: false, reason: "code_wrong" });
  });
});

describe("roles and apps (AC-AUTH-06, 10, 11, 20)", () => {
  it("AC-AUTH-06 an existing customer signs in again without being created twice", async () => {
    provider.addUser(PHONE, "customer");
    await auth.requestCode(RAW, "customer");
    expect(await auth.verifyCode(RAW, provider.code, "customer")).toMatchObject({ ok: true, user: { role: "customer", created: false } });
  });

  it("AC-AUTH-10 a new number in the cook app becomes a cook", async () => {
    await auth.requestCode(RAW, "cook");
    expect(await auth.verifyCode(RAW, provider.code, "cook")).toMatchObject({ ok: true, user: { role: "cook", created: true } });
  });

  it.each([
    ["customer", "cook"],
    ["cook", "customer"],
    ["admin", "customer"],
    ["admin", "cook"],
    ["dietitian", "cook"],
  ] as const)("AC-AUTH-11 a %s number is refused in the %s app, and only after the right code", async (role, app) => {
    provider.addUser(PHONE, role);
    await auth.requestCode(RAW, app);
    expect(await auth.verifyCode(RAW, "000000", app)).toEqual({ ok: false, reason: "code_wrong" });
    expect(await auth.verifyCode(RAW, provider.code, app)).toEqual({ ok: false, reason: "different_app" });
  });

  it("AC-AUTH-20 a switched-off cook cannot sign in by code", async () => {
    provider.addUser(PHONE, "cook", false);
    await auth.requestCode(RAW, "cook");
    expect(await auth.verifyCode(RAW, provider.code, "cook")).toEqual({ ok: false, reason: "inactive" });
  });
});

describe("review fixes (AC-AUTH-04, 05)", () => {
  it("AC-AUTH-05 a locked number gets no new codes either", async () => {
    for (let i = 0; i < 5; i++) await auth.verifyCode(RAW, "000000", "customer");
    const sentBefore = provider.sent.length;
    const r = await auth.requestCode(RAW, "customer");
    expect(r).toMatchObject({ ok: false, reason: "too_many_requests" });
    expect(provider.sent.length).toBe(sentBefore);
  });

  it("AC-AUTH-05 a burst of parallel guesses reaches the provider at most 5 times", async () => {
    await auth.requestCode(RAW, "customer");
    const guesses = Array.from({ length: 50 }, (_, i) => String(100000 + i));
    await Promise.all(guesses.map((g) => auth.verifyCode(RAW, g, "customer")));
    expect(provider.verifyCalls).toBeLessThanOrEqual(5);
    expect(await auth.verifyCode(RAW, provider.code, "customer")).toMatchObject({ ok: false, reason: "locked" });
  });

  it("AC-AUTH-04 a missing caller address still counts against one shared limit", async () => {
    const numbers = Array.from({ length: 21 }, (_, i) => `98765${String(10000 + i)}`);
    const answers = [];
    for (const n of numbers) answers.push(await auth.requestCode(n, "customer"));
    expect(answers.filter((a) => a.ok).length).toBe(20);
    expect(answers[20]).toMatchObject({ ok: false, reason: "too_many_requests" });
  });
});

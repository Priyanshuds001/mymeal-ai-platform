import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPaymentLink, gatewayEnv, maskedLabel, parsePaymentEvent, verifySignature, type Fetch } from "./gateway";

const SUB = "3f0c8a52-1b6e-4c1d-9a55-0d2c7f6b1e21";
const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("hex");
const ENV = { keyId: "rzp_test_x", keySecret: "sek", webhookSecret: "whsec" };

const event = (over: Record<string, unknown> = {}, entity: Record<string, unknown> = {}) =>
  JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_1", amount: 150000, method: "upi", vpa: "asha@upi", notes: { subscription_id: SUB }, ...entity } } },
    ...over,
  });

describe("AC-SUB-09 the webhook signature", () => {
  const body = event();
  it("accepts a body signed with the secret", () => {
    expect(verifySignature(body, sign(body, "whsec"), "whsec")).toBe(true);
  });
  it("refuses a wrong secret, a changed body, a missing or short signature and an empty secret", () => {
    expect(verifySignature(body, sign(body, "other"), "whsec")).toBe(false);
    expect(verifySignature(body + " ", sign(body, "whsec"), "whsec")).toBe(false);
    expect(verifySignature(body, null, "whsec")).toBe(false);
    expect(verifySignature(body, "", "whsec")).toBe(false);
    expect(verifySignature(body, "abc", "whsec")).toBe(false);
    expect(verifySignature(body, sign(body, "whsec"), "")).toBe(false);
  });
});

describe("AC-SUB-07, 09 reading a payment event", () => {
  it("reads a captured payment and keeps a masked label, never the UPI id", () => {
    const e = parsePaymentEvent(event());
    expect(e).toEqual({ status: "captured", subscriptionId: SUB, amountPaise: 150000, gatewayRef: "pay_1", label: "UPI" });
    expect(JSON.stringify(e)).not.toContain("asha@upi");
  });
  it("keeps only the last four digits of a card", () => {
    const e = parsePaymentEvent(event({}, { method: "card", card: { last4: "4242", number: "4111111111114242" } }));
    expect(e?.label).toBe("Card ending 4242");
    expect(JSON.stringify(e)).not.toContain("4111");
  });
  it("reads a failed payment", () => {
    expect(parsePaymentEvent(event({ event: "payment.failed" }))?.status).toBe("failed");
  });
  it("ignores other events, bad JSON, a missing or invalid subscription id, and a bad amount", () => {
    expect(parsePaymentEvent(event({ event: "order.paid" }))).toBeNull();
    expect(parsePaymentEvent("not json")).toBeNull();
    expect(parsePaymentEvent(event({}, { notes: {} }))).toBeNull();
    expect(parsePaymentEvent(event({}, { notes: { subscription_id: "x'; drop table" } }))).toBeNull();
    expect(parsePaymentEvent(event({}, { amount: 12.5 }))).toBeNull();
    expect(parsePaymentEvent(event({}, { amount: -1 }))).toBeNull();
    expect(parsePaymentEvent(event({}, { id: "" }))).toBeNull();
  });
  it("ignores a payment that is not in rupees", () => {
    expect(parsePaymentEvent(event({}, { currency: "USD" }))).toBeNull();
    expect(parsePaymentEvent(event({}, { currency: "INR" }))?.amountPaise).toBe(150000);
  });
  it("labels nothing for an unknown method or a bad card tail", () => {
    expect(maskedLabel("wallet", undefined)).toBeNull();
    expect(maskedLabel("card", "42")).toBeNull();
  });
});

describe("gatewayEnv", () => {
  it("is null until all three settings exist", () => {
    expect(gatewayEnv({})).toBeNull();
    expect(gatewayEnv({ RAZORPAY_KEY_ID: "a", RAZORPAY_KEY_SECRET: "b" })).toBeNull();
    expect(gatewayEnv({ RAZORPAY_KEY_ID: "a", RAZORPAY_KEY_SECRET: "b", RAZORPAY_WEBHOOK_SECRET: " c " })).toEqual({ keyId: "a", keySecret: "b", webhookSecret: "c" });
  });
});

describe("AC-SUB-08 creating the payment page", () => {
  const input = { amountPaise: 150000, subscriptionId: SUB, description: "MyMeal AI weekly plan", callbackUrl: "https://example.test/done" };
  it("sends the amount it was given, the subscription id in the notes, and the key as Basic auth", async () => {
    let seen: Parameters<Fetch>[1] | null = null;
    const fake: Fetch = async (_u, init) => {
      seen = init;
      return { ok: true, json: async () => ({ id: "plink_1", short_url: "https://rzp.io/i/abc" }) };
    };
    const r = await createPaymentLink(input, ENV, fake);
    expect(r).toEqual({ ok: true, url: "https://rzp.io/i/abc", id: "plink_1" });
    const body = JSON.parse(seen!.body!);
    expect(body).toMatchObject({ amount: 150000, currency: "INR", notes: { subscription_id: SUB }, accept_partial: false });
    // the daily job may end an unpaid checkout after 24 hours, so the page must close before that
    const hoursOpen = (body.expire_by - Date.now() / 1000) / 3600;
    expect(Number.isInteger(body.expire_by)).toBe(true);
    expect(hoursOpen).toBeGreaterThan(22.9);
    expect(hoursOpen).toBeLessThan(23.1);
    expect(seen!.headers.Authorization).toBe(`Basic ${Buffer.from("rzp_test_x:sek").toString("base64")}`);
  });
  it("opens the payment page again for the same plan: the gateway refuses a reference it has seen, or one over 40 characters", async () => {
    const seen = new Set<string>();
    const strict: Fetch = async (_url, init) => {
      const ref = JSON.parse(init.body!).reference_id as string;
      if (seen.has(ref) || ref.length > 40) return { ok: false, json: async () => ({}) };
      seen.add(ref);
      return { ok: true, json: async () => ({ id: "plink_1", short_url: "https://rzp.io/i/abc" }) };
    };
    for (let i = 0; i < 3; i++) expect((await createPaymentLink(input, ENV, strict)).ok).toBe(true);
  });
  it("says payments are not set up when the keys are missing, without calling the gateway", async () => {
    let called = false;
    const fake: Fetch = async () => ((called = true), { ok: true, json: async () => ({}) });
    expect(await createPaymentLink(input, null, fake)).toEqual({ ok: false, reason: "not_configured" });
    expect(called).toBe(false);
  });
  it("fails plainly on a refused call, a thrown call, a non-https link, and a bad amount", async () => {
    expect(await createPaymentLink(input, ENV, async () => ({ ok: false, json: async () => ({}) }))).toEqual({ ok: false, reason: "gateway_error" });
    expect(await createPaymentLink(input, ENV, async () => { throw new Error("down"); })).toEqual({ ok: false, reason: "gateway_error" });
    expect(await createPaymentLink(input, ENV, async () => ({ ok: true, json: async () => ({ id: "plink_1", short_url: "http://evil.test" }) }))).toEqual({ ok: false, reason: "gateway_error" });
    expect(await createPaymentLink({ ...input, amountPaise: 0 }, ENV, async () => ({ ok: true, json: async () => ({}) }))).toEqual({ ok: false, reason: "gateway_error" });
  });
});

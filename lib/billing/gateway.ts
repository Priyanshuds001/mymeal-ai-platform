import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * The payment partner (default Razorpay), spec 010 AC-SUB-07 to 12. Web-only: it holds the gateway secret, which never reaches a phone.
 * - The amount is always passed in by the caller from the database; nothing here reads an amount from a request.
 * - A webhook is trusted only after its signature checks out (constant-time compare). Nothing is read before that.
 * - Only a masked label is kept ("Card ending 4242", "UPI"). A card number, a UPI id and any token are dropped here, before the database.
 * The gateway is a replaceable adapter: another gateway changes this file only.
 */
export interface GatewayEnv {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

/** The three server settings, or null when payments are not set up yet (the routes then say so plainly). */
export function gatewayEnv(env: Record<string, string | undefined> = process.env): GatewayEnv | null {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!keyId || !keySecret || !webhookSecret) return null;
  return { keyId, keySecret, webhookSecret };
}

/** True only for a body signed with the webhook secret. A missing signature, a missing secret or a different length is false. */
export function verifySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface PaymentEvent {
  status: "captured" | "failed";
  subscriptionId: string;
  amountPaise: number;
  /** The gateway's payment id: unique per payment, so a duplicate capture is caught by the database. */
  gatewayRef: string;
  /** A masked label for display only. */
  label: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the customer sees as their payment method. A UPI id and a full card number are never copied. */
export function maskedLabel(method: unknown, last4: unknown): string | null {
  if (method === "card" && typeof last4 === "string" && /^\d{4}$/.test(last4)) return `Card ending ${last4}`;
  if (method === "upi") return "UPI";
  return null;
}

/** Reads a verified webhook body. Returns null for an event this app does not act on, or one without our subscription id. */
export function parsePaymentEvent(rawBody: string): PaymentEvent | null {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const b = body as { event?: unknown; payload?: { payment?: { entity?: Record<string, unknown> } } };
  const status = b.event === "payment.captured" ? "captured" : b.event === "payment.failed" ? "failed" : null;
  const p = b.payload?.payment?.entity;
  if (!status || !p) return null;
  const notes = (p.notes ?? {}) as Record<string, unknown>;
  const subscriptionId = typeof notes.subscription_id === "string" ? notes.subscription_id : "";
  if (p.currency !== undefined && p.currency !== "INR") return null;   // only rupee payments are acted on
  const amount = p.amount;
  if (!UUID.test(subscriptionId) || typeof p.id !== "string" || !p.id || typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) return null;
  const card = (p.card ?? {}) as { last4?: unknown };
  return { status, subscriptionId, amountPaise: amount, gatewayRef: p.id, label: maskedLabel(p.method, card.last4) };
}

export type CreateLinkResult = { ok: true; url: string; id: string } | { ok: false; reason: "not_configured" | "gateway_error" };

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>;

const LINKS = "https://api.razorpay.com/v1/payment_links";
const headers = (env: GatewayEnv) => ({ "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${env.keyId}:${env.keySecret}`).toString("base64")}` });

/** The page closes before the daily job may end its checkout, 24 hours after it was opened (0106): a closed checkout must never take money. */
const LINK_HOURS = 23;

/**
 * A hosted payment page for one subscription (AC-SUB-08). `amountPaise` comes from the database, never from the phone. The subscription id
 * rides in the gateway's notes so the signed webhook can say which subscription was paid. The customer pays on the gateway's page.
 */
export async function createPaymentLink(
  input: { amountPaise: number; subscriptionId: string; description: string; callbackUrl?: string; closesAt?: number },
  env: GatewayEnv | null,
  fetcher: Fetch = fetch as unknown as Fetch,
): Promise<CreateLinkResult> {
  if (!env) return { ok: false, reason: "not_configured" };
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) return { ok: false, reason: "gateway_error" };
  try {
    const res = await fetcher(LINKS, {
      method: "POST",
      headers: headers(env),
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        accept_partial: false,
        expire_by: input.closesAt ?? Math.floor(Date.now() / 1000) + LINK_HOURS * 3600, // seconds, as the gateway expects
        reference_id: randomUUID(), // new each time: the gateway refuses one it has seen, so tapping Pay again would fail
        description: input.description,
        ...(input.callbackUrl ? { callback_url: input.callbackUrl, callback_method: "get" } : {}),
        notes: { subscription_id: input.subscriptionId },
      }),
    });
    if (!res.ok) return { ok: false, reason: "gateway_error" };
    const body = (await res.json()) as { id?: unknown; short_url?: unknown };
    return typeof body.short_url === "string" && body.short_url.startsWith("https://") && typeof body.id === "string" && body.id ? { ok: true, url: body.short_url, id: body.id } : { ok: false, reason: "gateway_error" };
  } catch {
    return { ok: false, reason: "gateway_error" };
  }
}

/**
 * Closes a payment page so nobody can pay on it any more (AC-SUB-12). The gateway cancels only a page that is still open, so when it
 * refuses, the page is looked up. "open" means it may still take money: the caller must not open another.
 */
export async function closePaymentPage(id: string, env: GatewayEnv, fetcher: Fetch = fetch as unknown as Fetch): Promise<"closed" | "paid" | "open"> {
  const url = `${LINKS}/${encodeURIComponent(id)}`;
  try {
    if ((await fetcher(`${url}/cancel`, { method: "POST", headers: headers(env) })).ok) return "closed";
    const res = await fetcher(url, { method: "GET", headers: headers(env) });
    if (!res.ok) return res.status === 400 || res.status === 404 ? "closed" : "open"; // these keys have no such page, for example after moving from test to live
    const { status } = (await res.json()) as { status?: unknown };
    return status === "paid" || status === "partially_paid" ? "paid" : status === "cancelled" || status === "expired" ? "closed" : "open";
  } catch {
    return "open";
  }
}

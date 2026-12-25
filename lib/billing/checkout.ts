import { closePaymentPage, createPaymentLink, type Fetch, type GatewayEnv } from "./gateway";

/** What the checkout needs from the database. `last` and `save` are server-only; `begin` runs as the customer. */
export interface CheckoutDb {
  /** The page this home opened last, and whether its checkout still waits for the money. */
  last(): Promise<{ linkId: string; waiting: boolean } | null>;
  /** `closesAt` (seconds) is set for a renewal, whose page must close before the plan can end. */
  begin(): Promise<{ ok: true; subscriptionId: string; amountPaise: number; closesAt?: number } | { ok: false; status: Refusal }>;
  /** Remembers the new page and gives back the one it replaced. Refused when the checkout ended or now expects another amount. */
  save(subscriptionId: string, linkId: string, amountPaise: number): Promise<{ ok: true; replaced: string | null } | { ok: false }>;
}

/** `not_due`: too early or too late to renew, or no paid plan. `paused`: resume first. */
export type Refusal = "not_available" | "plan_open" | "save_failed" | "not_due" | "paused";

export type CheckoutReply =
  | { status: "ok"; url: string; subscriptionId: string }
  | { status: Refusal | "gateway_error" | "payment_received" };

/**
 * Closes the page a home opened last, before a new one opens or the plan is cancelled (AC-SUB-12, 18). "payment_received": it was paid a
 * moment ago and the gateway's signed message is still on its way. "gateway_error": it may still take money.
 */
export async function closeLastPage(last: { linkId: string; waiting: boolean } | null, env: GatewayEnv, fetcher?: Fetch): Promise<"closed" | "payment_received" | "gateway_error"> {
  if (!last) return "closed";
  const state = await closePaymentPage(last.linkId, env, fetcher);
  return state === "open" ? "gateway_error" : state === "paid" && last.waiting ? "payment_received" : "closed";
}

/**
 * Opens a payment page and leaves no older one open (AC-SUB-12), so a family cannot pay for a plan they no longer chose, or twice.
 * The older page is closed BEFORE the checkout changes: if it cannot be closed, it still matches the plan and price on record.
 */
export async function openCheckout(db: CheckoutDb, env: GatewayEnv, description: string, fetcher?: Fetch): Promise<CheckoutReply> {
  const last = await db.last();
  const closed = await closeLastPage(last, env, fetcher);
  if (closed !== "closed") return { status: closed }; // after "payment_received" a second page would charge them again

  const checkout = await db.begin();
  if (!checkout.ok) return { status: checkout.status };

  const link = await createPaymentLink({ amountPaise: checkout.amountPaise, subscriptionId: checkout.subscriptionId, description, closesAt: checkout.closesAt }, env, fetcher);
  if (!link.ok) return { status: "gateway_error" };

  const saved = await db.save(checkout.subscriptionId, link.id, checkout.amountPaise);
  if (!saved.ok) {
    await closePaymentPage(link.id, env, fetcher); // a page we could not remember is never handed out
    return { status: "save_failed" };
  }
  // only when two taps ran at the same moment: the other tap's page
  if (saved.replaced && saved.replaced !== last?.linkId) await closePaymentPage(saved.replaced, env, fetcher);
  return { status: "ok", url: link.url, subscriptionId: checkout.subscriptionId };
}

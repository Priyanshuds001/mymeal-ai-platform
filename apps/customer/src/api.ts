import type { OptionView } from "@core/plan-review/swap-offers";
import { supabase } from "./supabase";

export type MakePlanResult = { status: "saved" | "exists" | "needs_input" | "already_running" | "engine_unavailable" | "switched_off" | "rejected" | "bad_dates" | "save_failed" | "sign_in" | "forbidden" | "needs_answers"; message?: string; planId?: string; questions?: { personId: string; questionId: string }[] };

export type SwapOffersResult =
  | { status: "ok"; options: OptionView[] }
  | { status: "refused"; message: string }
  | { status: "save_failed" | "sign_in" | "forbidden" | "bad_request" };

/**
 * AC-NAT-08: some things need the server key, which a phone never holds (making a plan, preparing swap offers), so the app asks the server
 * with its own sign-in token. The household comes from the token on the server, never from anything sent here. Over a development
 * network plain http is allowed; a production build must use https.
 */
export async function callServer<T extends { status: string }>(path: string, body: Record<string, unknown>): Promise<T | { status: "save_failed" | "sign_in" }> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!base || (!__DEV__ && !base.startsWith("https://"))) return { status: "save_failed" };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: "sign_in" };
  try {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const reply = (await res.json()) as T;
    return reply && typeof reply.status === "string" ? reply : { status: "save_failed" };
  } catch {
    return { status: "save_failed" };
  }
}

/** Spec 029: after health answers change, the server checks the held meals again and releases the safe ones. A failure leaves them held. */
export const recheckOnServer = () => callServer<{ status: "ok" | "save_failed" | "sign_in"; released?: number }>("/api/plan/recheck", {});

export type CheckoutResult =
  | { status: "ok"; url: string; subscriptionId: string }
  | { status: "payments_not_ready" | "not_available" | "plan_open" | "not_due" | "paused" | "no_household" | "gateway_error" | "payment_received" | "save_failed" | "sign_in" | "forbidden" | "bad_request" };

/** AC-SUB-08: asks the server for a hosted payment page. Only the plan kind is sent; the household comes from the token and the amount from the database. */
export const startCheckoutOnServer = (kind: string): Promise<CheckoutResult> => callServer<CheckoutResult>("/api/billing/checkout", { kind }) as Promise<CheckoutResult>;

/** AC-SUB-25: a payment page for the next days of the plan the family has. Nothing about the plan or price is sent. */
export const startRenewalOnServer = (): Promise<CheckoutResult> => callServer<CheckoutResult>("/api/billing/checkout", { renew: true }) as Promise<CheckoutResult>;

/**
 * AC-SUB-18: before a plan is cancelled the server closes any payment page still open in a browser, so nobody pays for a cancelled plan.
 * When that fails nothing may be cancelled yet.
 */
export async function closePaymentPageOnServer(): Promise<{ ok: true } | { ok: false; text: string }> {
  const r = await callServer<{ status: "closed" | "payment_received" | "gateway_error" | "forbidden" }>("/api/billing/close-page", {});
  if (r.status === "closed") return { ok: true };
  return { ok: false, text: r.status === "payment_received" ? "We just received a payment from you, and it reaches your plan in a few minutes. Nothing was changed. Please try again then." : "We could not save that. Nothing was changed. Please try again." };
}

export const makePlanOnServer = (dates: { from?: string; until?: string | null } = {}): Promise<MakePlanResult> => callServer<MakePlanResult>("/api/plan/generate", dates) as Promise<MakePlanResult>;

/** AC-NAT-07: the checked alternatives for one meal. Choosing one is done on the phone as the customer; the database re-checks it. */
export const swapOffersOnServer = (key: string, planId?: string): Promise<SwapOffersResult> => callServer<SwapOffersResult>("/api/plan/swaps", { key, planId }) as Promise<SwapOffersResult>;

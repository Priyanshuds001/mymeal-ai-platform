import type { BillingKind, PriceRow } from "@core/billing/plans";
import type { SubStatus } from "@core/billing/lifecycle";
import { planName } from "@core/account/my-plan";
import { loadPlan } from "./plan-data";
import { supabase } from "./supabase";

export interface Sub {
  id: string;
  status: SubStatus;
  kind: BillingKind | null;
  nextKind: BillingKind | null;
  isTrial: boolean;
  trialEndsOn: string | null;
  periodEndsOn: string | null;
  paymentLabel: string | null;
  graceUntil: string | null;
}

export interface InvoiceRow {
  number: string;
  issuedOn: string;
  amountPaise: number;
}

/** Everything the plan and subscription screens show, read as the signed-in customer (row-level security applies). */
export async function loadBilling() {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("signed_out");
  const plan = await loadPlan();
  const householdId = plan.ctx.householdId;
  const people = plan.ctx.loaded?.plan.people ?? [];

  const [prices, settings, subs, invoices] = await Promise.all([
    supabase.from("plan_prices").select("kind,price_paise,active"),
    supabase.from("billing_settings").select("trial_days,grace_days").maybeSingle(),
    householdId
      ? supabase.from("subscriptions").select("id,status,plan_kind,next_plan_kind,is_trial,trial_ends_on,period_ends_on,payment_label,grace_until").eq("household_id", householdId).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    householdId ? supabase.from("invoices").select("invoice_number,issued_at,payments(amount_paise)").order("issued_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (prices.error || settings.error || subs.error || invoices.error) throw new Error("billing_unavailable");

  const rows = (subs.data ?? []) as Record<string, unknown>[];
  const all: Sub[] = rows.map((r) => ({
    id: String(r.id),
    status: r.status as SubStatus,
    kind: (r.plan_kind as BillingKind | null) ?? null,
    nextKind: (r.next_plan_kind as BillingKind | null) ?? null,
    isTrial: r.is_trial === true,
    trialEndsOn: (r.trial_ends_on as string | null) ?? null,
    periodEndsOn: (r.period_ends_on as string | null) ?? null,
    paymentLabel: (r.payment_label as string | null) ?? null,
    graceUntil: (r.grace_until as string | null) ?? null,
  }));
  const pricesList: PriceRow[] = ((prices.data ?? []) as { kind: BillingKind; price_paise: number; active: boolean }[]).map((p) => ({ kind: p.kind, pricePaise: Number(p.price_paise), active: p.active }));
  const invoiceRows: InvoiceRow[] = ((invoices.data ?? []) as unknown as { invoice_number: string; issued_at: string; payments: { amount_paise: number } | { amount_paise: number }[] | null }[]).map((i) => {
    const pay = Array.isArray(i.payments) ? i.payments[0] : i.payments;
    return { number: i.invoice_number, issuedOn: i.issued_at.slice(0, 10), amountPaise: Number(pay?.amount_paise ?? 0) };
  });

  return {
    householdId,
    planName: planName(people.map((p) => p.goal)),
    peopleCount: people.length,
    mealsADay: new Set((plan.ctx.loaded?.plan.meals ?? []).map((m) => m.slot)).size || 4,
    today: new Date(plan.ctx.now().getTime() + 330 * 60000).toISOString().slice(0, 10), // India date
    prices: pricesList,
    trialDays: Number((settings.data as { trial_days?: number } | null)?.trial_days ?? 7),
    graceDays: Number((settings.data as { grace_days?: number } | null)?.grace_days ?? 3),
    /** The newest subscription, whatever its state; null when the household never chose a plan (skipped). */
    current: all[0] ?? null,
    trialUsed: all.some((s) => s.isTrial),
    invoices: invoiceRows,
  };
}

export type Billing = Awaited<ReturnType<typeof loadBilling>>;

const SAYS: Record<string, string> = {
  "23505": "You already have a plan, or you have used your free trial.",
  "23514": "That is not available right now.",
  "42501": "We could not find your household.",
};

/** One billing change through its database function, which repeats every rule. A failure returns a plain sentence and changes nothing. */
export async function billingCall(fn: string, args: Record<string, unknown>): Promise<{ ok: true } | { ok: false; text: string }> {
  try {
    const r = await supabase.rpc(fn, args);
    if (!r.error) return { ok: true };
    console.warn(`${fn} failed`, r.error.code);
    if (r.error.code === "23505" && /trial/i.test(r.error.message ?? "")) return { ok: false, text: "You have already used your free trial. Choose a paid plan to go on." };
    if (r.error.details === "grace") return { ok: false, text: "Your payment is due. Please renew your plan first, then pause your service." };
    return { ok: false, text: SAYS[r.error.code ?? ""] ?? "We could not save that. Nothing was changed. Please try again." };
  } catch {
    return { ok: false, text: "We could not save that. Nothing was changed. Please try again." };
  }
}

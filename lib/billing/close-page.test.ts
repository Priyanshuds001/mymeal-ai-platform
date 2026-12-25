import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), staffRpc: vi.fn(), page: null as { link_id: string; waiting: boolean } | null, role: "operations", redirect: vi.fn(), customer: true }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/lib/plan-review/recheck-live", () => ({ recheckHousehold: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({ rpc: m.rpc }) }));
vi.mock("@/app/admin/(screens)/load", () => ({ signedIn: async () => ({ me: { session: { role: "admin", adminRole: m.role, active: true } }, db: { rpc: m.staffRpc } }) }));
vi.mock("@/lib/auth/token-customer", () => ({
  customerFromRequest: async () => m.customer
    ? { ok: true, userId: "u", client: { from: () => ({ select: () => ({ eq: (_: string, owner: string) => ({ maybeSingle: async () => ({ data: owner === "u" ? { id: "h" } : null, error: null }) }) }) }) } }
    : { ok: false, status: 401 },
}));

import { POST } from "@/app/api/billing/close-page/route";
import { changeHomeService, deleteHome } from "@/app/admin/(screens)/customer-actions";

/** What the gateway says about the page: it cancels only an open one. */
let gateway: "open" | "paid" | "down";
let cancelled: string[];
const close = async () => { const r = await POST(new Request("http://x/api/billing/close-page", { method: "POST", body: "{}" })); return [r.status, (await r.json()).status]; };
const form = (v: Record<string, string>) => { const f = new FormData(); Object.entries(v).forEach(([k, x]) => f.set(k, x)); return f; };
const stop = (to = "cancelled", reason = "Asked", prev = {}) => changeHomeService(prev, form({ householdId: "h", to, reason }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(m, { page: { link_id: "plink_1", waiting: true }, role: "operations", customer: true });
  gateway = "open";
  cancelled = [];
  m.rpc.mockImplementation(() => ({ maybeSingle: async () => ({ data: m.page, error: null }) }));
  m.staffRpc.mockResolvedValue({ error: null });
  for (const k of ["KEY_ID", "KEY_SECRET", "WEBHOOK_SECRET"]) vi.stubEnv(`RAZORPAY_${k}`, "test");
  vi.stubGlobal("fetch", async (url: string) => {
    if (gateway === "down") throw new Error("down");
    if (!url.endsWith("/cancel")) return { ok: true, status: 200, json: async () => ({ status: gateway }) };
    if (gateway === "paid") return { ok: false, status: 400, json: async () => ({}) };
    cancelled.push(url.split("/").at(-2)!);
    return { ok: true, status: 200, json: async () => ({}) };
  });
});

describe("AC-SUB-18 the payment page is closed before a plan is cancelled", () => {
  it("closes the family's own page", async () => {
    expect(await close()).toEqual([200, "closed"]);
    expect(m.rpc).toHaveBeenCalledWith("last_payment_page", { p_household: "h" });
    expect(cancelled).toEqual(["plink_1"]);
  });

  it("says when it was just paid or cannot be closed, so the app does not cancel yet", async () => {
    gateway = "paid";
    expect(await close()).toEqual([200, "payment_received"]);
    m.page!.waiting = false; // that payment has arrived
    expect(await close()).toEqual([200, "closed"]);
    gateway = "down";
    expect(await close()).toEqual([200, "gateway_error"]);
  });

  it("has nothing to close without a page or without payments, and refuses a visitor", async () => {
    m.page = null;
    expect(await close()).toEqual([200, "closed"]);
    vi.stubEnv("RAZORPAY_KEY_ID", "");
    expect(await close()).toEqual([200, "closed"]);
    m.customer = false;
    expect(await close()).toEqual([401, "sign_in"]);
    expect(cancelled).toEqual([]);
  });

  it("closes it before staff cancel the service or delete the home, not when they pause", async () => {
    await stop("paused");
    expect(cancelled).toEqual([]);
    expect(await stop()).toEqual({ done: "Cancelled." });
    await deleteHome({}, form({ householdId: "h", reason: "Moved" }));
    expect(cancelled).toEqual(["plink_1", "plink_1"]);
    expect(m.staffRpc.mock.calls.map((c) => c[0])).toEqual(["set_service", "set_service", "delete_home"]);
  });

  it("changes nothing for staff while the page cannot be closed, and tells them about money that just came in before they cancel", async () => {
    gateway = "down";
    expect((await stop()).error).toMatch(/could not be closed/);
    expect((await deleteHome({}, form({ householdId: "h", reason: "Moved" }))).error).toMatch(/could not be closed/);
    gateway = "paid";
    expect((await deleteHome({}, form({ householdId: "h", reason: "Moved" }))).error).toMatch(/paid a moment ago/);
    const warned = await stop();
    expect(warned.error).toMatch(/check that payment for a refund/);
    expect(m.staffRpc).not.toHaveBeenCalled();
    expect(await stop("cancelled", "Asked", warned)).toEqual({ done: "Cancelled." });
  });

  it("closes nothing for staff who may not cancel, or who gave no reason", async () => {
    await stop("cancelled", "");
    m.role = "ai_quality";
    await stop();
    expect(cancelled).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { openCheckout, type CheckoutDb } from "./checkout";
import type { Fetch } from "./gateway";

const ENV = { keyId: "rzp_test_x", keySecret: "sek", webhookSecret: "whsec" };
type State = "created" | "paid" | "cancelled" | "expired";

/** A stand-in gateway with the real one's rules: only an open page can be cancelled, and a page can be looked up. */
function world(o: { down?: string } = {}) {
  const pages = new Map<string, State>();
  const calls: string[] = [];
  let page: { linkId: string; waiting: boolean } | null = null;
  const fetcher: Fetch = async (url, init) => {
    const path = url.replace("https://api.razorpay.com/v1/payment_links", "");
    calls.push(`${init.method} ${path}`);
    if (o.down && `${init.method} ${path}`.includes(o.down)) throw new Error("down");
    if (path === "") {
      const id = `plink_${pages.size + 1}`;
      pages.set(id, "created");
      return { ok: true, status: 200, json: async () => ({ id, short_url: `https://rzp.io/i/${id}` }) };
    }
    const [, id, cancel] = path.split("/");
    const state = pages.get(id);
    if (!state || (cancel && state !== "created")) return { ok: false, status: 400, json: async () => ({}) };
    if (cancel) pages.set(id, "cancelled");
    return { ok: true, status: 200, json: async () => ({ id, status: pages.get(id) }) };
  };
  const db: CheckoutDb = {
    last: async () => page,
    begin: async () => (calls.push("begin"), { ok: true, subscriptionId: "sub", amountPaise: 150000 }),
    save: async (_s, linkId) => {
      const replaced = page?.linkId ?? null;
      page = { linkId, waiting: true };
      return { ok: true, replaced };
    },
  };
  const open = () => [...pages].filter(([, s]) => s === "created").map(([id]) => id);
  return { pages, calls, db, fetcher, open, remember: (linkId: string, waiting = true) => void (page = { linkId, waiting }), tap: (d = db) => openCheckout(d, ENV, "MyMeal AI weekly plan", fetcher) };
}

describe("AC-SUB-12 one open payment page", () => {
  it("closes the older page when a new one opens", async () => {
    const w = world();
    for (const id of ["plink_1", "plink_2", "plink_3"]) {
      expect(await w.tap()).toEqual({ status: "ok", url: `https://rzp.io/i/${id}`, subscriptionId: "sub" });
      expect(w.open()).toEqual([id]);
    }
  });

  it("opens no second page when the first was just paid, and changes nothing", async () => {
    const w = world();
    await w.tap();
    w.pages.set("plink_1", "paid");
    w.calls.length = 0;
    expect(await w.tap()).toEqual({ status: "payment_received" });
    expect(w.calls).not.toContain("begin");
    expect(w.pages.size).toBe(1);
  });

  it("goes on when the older page was paid for an earlier plan, has run out, or belongs to other keys", async () => {
    for (const set of [(w: ReturnType<typeof world>) => { w.pages.set("old", "paid"); w.remember("old", false); }, (w: ReturnType<typeof world>) => { w.pages.set("old", "expired"); w.remember("old"); }, (w: ReturnType<typeof world>) => w.remember("unknown")]) {
      const w = world();
      set(w);
      expect((await w.tap()).status).toBe("ok");
      expect(w.open()).toHaveLength(1);
    }
  });

  it("changes nothing when the older page cannot be closed", async () => {
    const w = world({ down: "plink_1" });
    await w.tap();
    w.calls.length = 0;
    expect(await w.tap()).toEqual({ status: "gateway_error" });
    expect(w.calls).not.toContain("begin");
    expect(w.open()).toEqual(["plink_1"]);
  });

  it("closes the new page when it cannot be remembered", async () => {
    const w = world();
    expect(await w.tap({ ...w.db, save: async () => ({ ok: false }) })).toEqual({ status: "save_failed" });
    expect(w.open()).toEqual([]);
  });

  it("leaves one page open when two taps run at the same moment", async () => {
    const w = world();
    const r = await Promise.all([w.tap(), w.tap()]);
    expect(r.map((x) => x.status)).toEqual(["ok", "ok"]);
    expect(w.open()).toHaveLength(1);
  });

  it("closes a renewal page when the database says, and a first checkout after 23 hours", async () => {
    const w = world();
    const closes: number[] = [];
    const spy: Fetch = async (url, init) => { if (url.endsWith("payment_links")) closes.push(JSON.parse(init.body!).expire_by); return w.fetcher(url, init); };
    await openCheckout({ ...w.db, begin: async () => ({ ok: true, subscriptionId: "sub", amountPaise: 150000, closesAt: 1798400000 }) }, ENV, "MyMeal AI plan renewal", spy);
    await openCheckout(w.db, ENV, "MyMeal AI weekly plan", spy);
    expect(closes[0]).toBe(1798400000);
    expect(Math.round((closes[1] - Date.now() / 1000) / 3600)).toBe(23);
  });

  it("passes on why a checkout was refused, and opens no page", async () => {
    const w = world();
    expect(await w.tap({ ...w.db, begin: async () => ({ ok: false, status: "plan_open" }) })).toEqual({ status: "plan_open" });
    expect(w.pages.size).toBe(0);
  });
});

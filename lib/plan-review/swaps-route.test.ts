import { beforeEach, describe, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth/token-customer", () => ({ customerFromRequest: async () => ({ ok: true, userId: "u", client: {} }) }));
vi.mock("@/lib/domain/load-limits", () => ({ loadPlanLimits: async () => ({}) }));
vi.mock("@/lib/plan-review/live-context", () => ({ serverOfferSwaps: () => async () => ({ ok: false }) }));
vi.mock("@/lib/plan-review/supabase-port", () => ({ planDbFrom: () => ({}) }));
vi.mock("@/lib/plan-review/context-from-client", () => ({ planContextFrom: async () => ({}) }));
vi.mock("@/lib/plan-review/swap-offers", () => ({ swapOffers: async (_: unknown, key: string) => { asked.push(key); return { ok: true, options: [] }; } }));

import { POST } from "@/app/api/plan/swaps/route";
import { mealKey } from "./plan";

const post = (key: unknown) => POST(new Request("http://x/api/plan/swaps", { method: "POST", body: JSON.stringify({ key }) }));
const people = (n: number) => Array.from({ length: n }, (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`);

describe("the phone's swap route", () => {
  beforeEach(() => { asked.length = 0; });
  it("offers swaps for a meal a big family shares (the key names every eater)", async () => {
    for (const n of [1, 2, 3, 6, 12]) {
      const key = mealKey({ day: 2, slot: "breakfast", personIds: people(n) });
      expect((await post(key)).status, `${n} people`).toBe(200);
      expect(asked.at(-1)).toBe(key);
    }
  });
  it("still refuses a missing or absurdly long key", async () => {
    for (const bad of [undefined, 5, "", "x".repeat(2001)]) expect((await post(bad)).status).toBe(400);
    expect(asked).toEqual([]);
  });
});

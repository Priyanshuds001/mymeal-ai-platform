import { beforeEach, describe, expect, it, vi } from "vitest";

const row = vi.hoisted(() => ({ value: null as null | { role: string; admin_role: string | null; active: boolean } }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`go ${to}`); } }));
vi.mock("../supabase/server", () => ({
  userClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: row.value ? { id: "u" } : null }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2" } }) },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row.value }) }) }) }),
    rpc: async () => ({ data: true }),
  }),
}));

import { requireStaff } from "./current-user";

describe("requireStaff: the website is for staff only (spec 012)", () => {
  beforeEach(() => { row.value = null; });
  it("sends everyone else to the staff sign-in page, which can sign them out", async () => {
    await expect(requireStaff()).rejects.toThrow("go /admin/sign-in");
    for (const role of ["customer", "cook"]) {
      row.value = { role, admin_role: null, active: true };
      await expect(requireStaff()).rejects.toThrow("go /admin/sign-in");   // "/" leads back to /admin, so it would go round for ever
    }
    row.value = { role: "admin", admin_role: "operations", active: false };
    await expect(requireStaff()).rejects.toThrow("go /admin/sign-in");
  });
  it("lets staff in", async () => {
    row.value = { role: "admin", admin_role: "operations", active: true };
    await expect(requireStaff()).resolves.toMatchObject({ id: "u", session: { adminRole: "operations" } });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = vi.hoisted(() => ({ revalidatePath: vi.fn(), redirect: vi.fn(), rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: cache.revalidatePath, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: cache.redirect }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/app/admin/(screens)/load", () => ({ signedIn: async () => ({ allowed: true, db: { rpc: cache.rpc } }) }));

const { assign, changeDay, removeCook, setActive } = await import("@/app/admin/(screens)/actions");
const { coverLeave } = await import("@/app/admin/(screens)/day-actions");

const form = (values: Record<string, string>) => {
  const f = new FormData();
  Object.entries(values).forEach(([k, v]) => f.set(k, v));
  return f;
};

describe("saving from the admin screens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache.rpc.mockResolvedValue({ error: null });
  });

  // refresh() keeps pages the browser already loaded, so a deleted cook stayed in the directory
  it("drops every loaded admin page after a delete, before going to the directory", async () => {
    await removeCook({}, form({ cookId: "c" }));
    expect(cache.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
    expect(cache.revalidatePath.mock.invocationCallOrder[0]).toBeLessThan(cache.redirect.mock.invocationCallOrder[0]);
  });

  it("does the same after any other save", async () => {
    await setActive({}, form({ cookId: "c", active: "0" }));
    expect(cache.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it("leaves the pages alone when the save is refused", async () => {
    cache.rpc.mockResolvedValue({ error: { message: "no", code: "42501" } });
    await removeCook({}, form({ cookId: "c" }));
    expect(cache.revalidatePath).not.toHaveBeenCalled();
    expect(cache.redirect).not.toHaveBeenCalled();
  });

  // ActionForm shows the box for a reason only when the answer has warnings
  it("offers a reason after a clash, and sends it (AC-ADM-14)", async () => {
    const busy = "That cook already has a home at that time, or keeps the time for a paused home";
    const visit = { assignmentId: "a", leaveId: "l", day: "2027-01-06", from: "2027-01-06", cookId: "c", replace: "a" };
    for (const [act, fn] of [[changeDay, "change_for_day"], [coverLeave, "cover_cook_leave"], [assign, "replace_cook"]] as const) {
      cache.rpc.mockResolvedValue({ error: { message: "clash: cook_busy,home_covered", code: "23514" } });
      const warned = await act({}, form(visit));
      expect(warned, fn).toMatchObject({ warnedFor: "c", warnings: [busy, "This home already has a cook for those meals and dates"] });
      expect(cache.rpc).toHaveBeenLastCalledWith(fn, expect.objectContaining({ p_reason: null }));
      // a reason typed for one cook must not hide the clashes of another
      expect(await act(warned, form({ ...visit, cookId: "d", reason: "Family is away" })), fn).toMatchObject({ warnedFor: "d", warnings: [busy, expect.any(String)] });
      expect(cache.rpc).toHaveBeenLastCalledWith(fn, expect.objectContaining({ p_cook: "d", p_reason: null }));
      cache.rpc.mockResolvedValue({ error: null });
      expect((await act(warned, form({ ...visit, reason: " Family is away " }))).done, fn).toBeTruthy();
      expect(cache.rpc).toHaveBeenLastCalledWith(fn, expect.objectContaining({ p_reason: "Family is away" }));
    }
  });

  it("offers no reason for a refusal that a reason cannot change", async () => {
    cache.rpc.mockResolvedValue({ error: { message: "that cook is not approved or is turned off", code: "23514" } });
    for (const act of [changeDay, coverLeave]) expect(await act({}, form({ cookId: "c" }))).toEqual({ error: "That cook is not approved or is turned off" });
  });
});

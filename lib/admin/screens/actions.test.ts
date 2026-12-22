import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = vi.hoisted(() => ({ revalidatePath: vi.fn(), redirect: vi.fn(), rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: cache.revalidatePath, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: cache.redirect }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/app/admin/(screens)/load", () => ({ signedIn: async () => ({ allowed: true, db: { rpc: cache.rpc } }) }));

const { removeCook, setActive } = await import("@/app/admin/(screens)/actions");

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
});

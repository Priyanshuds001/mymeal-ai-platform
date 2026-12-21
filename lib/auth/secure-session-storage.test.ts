import { describe, expect, it } from "vitest";
import { createSessionStorage, type SecureKeyValue } from "./secure-session-storage";

function fakeStore(limit = 2048): SecureKeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItemAsync(k) {
      return data.get(k) ?? null;
    },
    async setItemAsync(k, v) {
      if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`bad key ${k}`);
      if (v.length > limit) throw new Error("value too large");
      data.set(k, v);
    },
    async deleteItemAsync(k) {
      data.delete(k);
    },
  };
}

const KEY = "sb-tjxggzqawexpbqcnafqp-auth-token";

describe("session storage on the phone (AC-NAT-02, 05)", () => {
  it("returns null when nothing is stored", async () => {
    expect(await createSessionStorage(fakeStore()).getItem(KEY)).toBeNull();
  });

  it("round-trips a small value", async () => {
    const s = createSessionStorage(fakeStore());
    await s.setItem(KEY, '{"a":1}');
    expect(await s.getItem(KEY)).toBe('{"a":1}');
  });

  it("splits a long session so no stored piece is over the secure-store limit, and puts it back together", async () => {
    const store = fakeStore(2048);
    const s = createSessionStorage(store);
    const long = JSON.stringify({ access_token: "x".repeat(6000), refresh_token: "y".repeat(200) });
    await s.setItem(KEY, long);
    expect(Math.max(...[...store.data.values()].map((v) => v.length))).toBeLessThanOrEqual(2048);
    expect(store.data.size).toBeGreaterThan(2);
    expect(await s.getItem(KEY)).toBe(long);
  });

  it("keeps multi-byte text intact", async () => {
    const s = createSessionStorage(fakeStore());
    const v = "नमस्ते".repeat(900);
    await s.setItem(KEY, v);
    expect(await s.getItem(KEY)).toBe(v);
  });

  it("removes old pieces when a shorter value replaces a longer one", async () => {
    const store = fakeStore();
    const s = createSessionStorage(store);
    await s.setItem(KEY, "z".repeat(7000));
    const before = store.data.size;
    await s.setItem(KEY, "short");
    expect(store.data.size).toBeLessThan(before);
    expect(await s.getItem(KEY)).toBe("short");
  });

  it("removeItem deletes every piece, so nothing of a signed-out session stays on the phone", async () => {
    const store = fakeStore();
    const s = createSessionStorage(store);
    await s.setItem(KEY, "q".repeat(7000));
    await s.removeItem(KEY);
    expect(store.data.size).toBe(0);
    expect(await s.getItem(KEY)).toBeNull();
  });

  it("returns null, not half a session, when a piece is missing", async () => {
    const store = fakeStore();
    const s = createSessionStorage(store);
    await s.setItem(KEY, "w".repeat(7000));
    const keys = [...store.data.keys()];
    store.data.delete(keys[keys.length - 1]);
    expect(await s.getItem(KEY)).toBeNull();
  });

  it("changes characters secure storage does not allow in a key", async () => {
    const s = createSessionStorage(fakeStore());
    await s.setItem("sb:odd key/with@chars", "v");
    expect(await s.getItem("sb:odd key/with@chars")).toBe("v");
  });
});

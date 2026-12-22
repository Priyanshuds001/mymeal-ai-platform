import { describe, expect, it } from "vitest";
import { adminEnv, publicEnv } from "./env";

const good = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
  SUPABASE_SERVICE_ROLE_KEY: "service-secret-value",
};

describe("supabase environment", () => {
  it("reads the public settings", () => {
    expect(publicEnv(good)).toEqual({ url: "https://abc.supabase.co", publishableKey: "sb_publishable_abc" });
  });

  it("reads the names without the NEXT_PUBLIC_ prefix, and prefers them", () => {
    const short = { SUPABASE_URL: "https://xyz.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xyz" };
    const want = { url: "https://xyz.supabase.co", publishableKey: "sb_publishable_xyz" };
    expect(publicEnv(short)).toEqual(want);
    expect(publicEnv({ ...good, ...short })).toEqual(want);
  });

  it("says which public setting is missing", () => {
    expect(() => publicEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() => publicEnv({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined })).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });

  it("refuses a URL that is not https", () => {
    expect(() => publicEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "http://abc.supabase.co" })).toThrow(/https/);
    expect(() => publicEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "not a url" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("the admin settings need the service-role key", () => {
    expect(adminEnv(good)).toEqual({ url: "https://abc.supabase.co", serviceRoleKey: "service-secret-value" });
    expect(() => adminEnv({ ...good, SUPABASE_SERVICE_ROLE_KEY: "" })).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("the public settings never carry the service-role key", () => {
    expect(JSON.stringify(publicEnv(good))).not.toContain("service-secret-value");
  });

  it("an error never repeats a key value", () => {
    try {
      publicEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "http://leak-me.example" });
    } catch (e) {
      expect(String(e)).not.toContain("leak-me");
    }
    try {
      adminEnv({ ...good, SUPABASE_SERVICE_ROLE_KEY: "" });
    } catch (e) {
      expect(String(e)).not.toContain("service-secret-value");
    }
  });
});

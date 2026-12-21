import { describe, expect, it } from "vitest";
import { nativeEnv } from "./native-env";

const OK = {
  EXPO_PUBLIC_SUPABASE_URL: "https://tjxggzqawexpbqcnafqp.supabase.co/",
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};

describe("the app's Supabase settings (AC-NAT-04)", () => {
  it("returns the project address and the publishable key", () => {
    expect(nativeEnv(OK)).toEqual({ url: "https://tjxggzqawexpbqcnafqp.supabase.co", publishableKey: "sb_publishable_example" });
  });

  it("names a missing setting without repeating any value", () => {
    expect(() => nativeEnv({ EXPO_PUBLIC_SUPABASE_URL: OK.EXPO_PUBLIC_SUPABASE_URL })).toThrow(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set/);
    expect(() => nativeEnv({ ...OK, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "  " })).toThrow(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set/);
  });

  it("refuses an address that is not https", () => {
    expect(() => nativeEnv({ ...OK, EXPO_PUBLIC_SUPABASE_URL: "http://example.com" })).toThrow(/https/);
    expect(() => nativeEnv({ ...OK, EXPO_PUBLIC_SUPABASE_URL: "not a url" })).toThrow(/not a valid URL/);
  });

  it("refuses to start when any public setting looks like a service-role key, because public settings are bundled into the app", () => {
    expect(() => nativeEnv({ ...OK, EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "secret-value-123" })).toThrow(/service-role/i);
    expect(() => nativeEnv({ ...OK, EXPO_PUBLIC_SERVICE_ROLE: "secret-value-123" })).toThrow(/service-role/i);
  });

  it("does not echo the secret in that error", () => {
    try {
      nativeEnv({ ...OK, EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "secret-value-123" });
    } catch (e) {
      expect(String(e)).not.toContain("secret-value-123");
    }
  });

  it("ignores settings that are not public ones", () => {
    expect(() => nativeEnv({ ...OK, SUPABASE_SERVICE_ROLE_KEY: "server-only-value" })).not.toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const LIB = path.join(ROOT, "lib");

/** Files that only the web app may use: they read cookies, redirect with Next.js, or hold the service-role key. */
const WEB_ONLY = new Set([
  "auth/current-user.ts",
  "auth/token-customer.ts",
  "supabase/server.ts",
  "supabase/admin.ts",
  "supabase/bearer-client.ts",
  "supabase/env.ts",
  "onboarding/live-context.ts",
  "plan-review/live-context.ts",
  "plan-review/generate-live.ts",
  "plan-review/recheck-live.ts",
  "billing/gateway.ts",
  "billing/home-page.ts",
]);

function walk(dir: string, skip: (p: string) => boolean = () => false): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (skip(full)) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full, skip));
    else out.push(full);
  }
  return out;
}

const rel = (base: string, p: string) => path.relative(base, p).split(path.sep).join("/");

const sharedFiles = walk(LIB).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !WEB_ONLY.has(rel(LIB, f)));

describe("the shared rules (AC-NAT-01)", () => {
  it("finds the shared rules to check", () => {
    expect(sharedFiles.length).toBeGreaterThan(80);
    expect(sharedFiles.some((f) => rel(LIB, f) === "domain/safety.ts")).toBe(true);
  });

  it("imports no React, Next.js or server-side Supabase code", () => {
    const bad: string[] = [];
    for (const f of sharedFiles) {
      const src = readFileSync(f, "utf8");
      const imports = [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);
      for (const spec of imports) {
        if (/^(react|react-dom|react-native|next|server-only)(\/|$)/.test(spec) || spec.startsWith("@supabase/ssr") || /supabase\/(server|admin)$/.test(spec) || /auth\/current-user$/.test(spec)) {
          bad.push(`${rel(LIB, f)} imports ${spec}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("uses @supabase/supabase-js only as a type, so the client is always passed in", () => {
    const bad: string[] = [];
    for (const f of sharedFiles) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/^\s*import\s+(?!type\b)[^;]*from\s*["']@supabase\/supabase-js["']/gm)) bad.push(`${rel(LIB, f)}: ${m[0].trim()}`);
    }
    expect(bad).toEqual([]);
  });

  it("never names the service-role key", () => {
    const bad = sharedFiles.filter((f) => /SERVICE_ROLE/i.test(readFileSync(f, "utf8"))).map((f) => rel(LIB, f));
    expect(bad).toEqual([]);
  });
});

describe("the native apps hold no service-role key (AC-NAT-04)", () => {
  const appDir = path.join(ROOT, "apps", "customer");
  const skip = (p: string) => /[\\/](node_modules|\.expo|dist|build|ios|android)$/.test(p);

  it("exists with an app config", () => {
    expect(existsSync(path.join(appDir, "app.json"))).toBe(true);
  });

  it("has no service-role key in any source, config or env file", () => {
    if (!existsSync(appDir)) return expect(existsSync(appDir)).toBe(true);
    const files = walk(appDir, skip).filter((f) => !/\.(png|jpg|jpeg|ico|ttf|otf|webp|lock)$/i.test(f) && statSync(f).size < 2_000_000);
    const bad = files.filter((f) => /service[_-]?role/i.test(readFileSync(f, "utf8"))).map((f) => rel(ROOT, f));
    expect(bad).toEqual([]);
  });

  it("keeps real env files out of git", () => {
    const ignore = readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    expect(ignore).toMatch(/\.env/);
  });
});

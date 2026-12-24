import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("security headers", () => {
  it("lets a form sent before the page's scripts load reach our own server, and tells other sites nothing", async () => {
    const [all] = await nextConfig.headers!();
    const value = (key: string) => all.headers.find((h) => h.key === key)?.value;
    expect(all.source).toBe("/:path*");
    // With "no-referrer" the browser sends `Origin: null` on such a form, and Next.js refuses it with an error page.
    expect(value("Referrer-Policy")).toBe("same-origin");
  });
});

import { createHmac } from "node:crypto";
import { devSignInAllowed } from "./session-user";

/**
 * One-click demo admin for this computer only. Staff still pass both steps: the server holds the demo account's password and
 * authenticator key, so the database rules (0085) stay as they are. Never offered by a production build or to another host name.
 */
export function demoStaffAllowed(env: Record<string, string | undefined>, host: string | null): boolean {
  return (
    devSignInAllowed(env) &&
    !!env.DEMO_ADMIN_EMAIL &&
    !!env.DEMO_ADMIN_PASSWORD &&
    !!env.DEMO_ADMIN_TOTP &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? "")
  );
}

/** The 6-digit code for a base32 key at a moment in time (RFC 6238, SHA-1, 30 seconds). */
export function totpCode(secret: string, atMs: number): string {
  let bits = "";
  for (const c of secret.toUpperCase()) {
    const v = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);
    if (v >= 0) bits += v.toString(2).padStart(5, "0");
  }
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

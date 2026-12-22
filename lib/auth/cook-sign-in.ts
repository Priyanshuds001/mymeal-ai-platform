/**
 * AC-COOK-08: a cook signs in with a name and a 4-digit PIN. The database checks the PIN and keeps the lockouts (spec 003); this
 * adds a limit per address and hands the phone a one-time token it swaps for a session. Pure: the server passes the port in.
 */
export type PinCheck = { ok: true; userId: string } | { ok: false; reason: "wrong" | "locked" | "admin_reset" | "inactive" };

export interface CookSignInPort {
  /** False when this address has tried too often. */
  allow(address: string): Promise<boolean>;
  checkPin(name: string, pin: string): Promise<PinCheck>;
  /** A one-time sign-in token for this cook, or null when the account cannot be signed in. */
  makeToken(userId: string): Promise<string | null>;
}

export type CookSignInResult =
  | { status: "ok"; tokenHash: string }
  | { status: "bad_request" | "too_many" | "wrong" | "locked" | "admin_reset" | "inactive" | "not_ready" };

export async function cookSignIn(port: CookSignInPort, body: unknown, address: string): Promise<CookSignInResult> {
  const { name, pin } = (typeof body === "object" && body !== null ? body : {}) as { name?: unknown; pin?: unknown };
  if (typeof name !== "string" || typeof pin !== "string" || !name.trim() || name.trim().length > 40 || !/^\d{4}$/.test(pin)) return { status: "bad_request" };
  if (!(await port.allow(address))) return { status: "too_many" };
  const check = await port.checkPin(name.trim(), pin);
  if (!check.ok) return { status: check.reason };
  const tokenHash = await port.makeToken(check.userId);
  return tokenHash ? { status: "ok", tokenHash } : { status: "not_ready" };
}

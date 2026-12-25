/**
 * AC-COOK-08: a cook signs in with a name and a 4-digit PIN. The database checks the PIN and keeps the lockouts (spec 003); this
 * adds a limit per address and hands the phone a one-time token it swaps for a session. Pure: the server passes the port in.
 */
export type PinCheck = { ok: true; userId: string; knownPhone?: boolean } | { ok: false; reason: "wrong" | "locked" | "admin_reset" | "inactive" };

export interface CookSignInPort {
  /** False when this address has tried too often, or everyone together has. A phone we know is not held back by the others. */
  allow(address: string, phone: string | null): Promise<boolean>;
  /** `phone` is the key a phone got after an earlier sign-in, or null. */
  checkPin(name: string, pin: string, phone: string | null): Promise<PinCheck>;
  /** A key for this phone, so someone else locking the name does not shut the cook out (AC-SF2-07). Null if none was made. */
  rememberPhone(userId: string): Promise<string | null>;
  /** A one-time sign-in token for this cook, or null when the account cannot be signed in. */
  makeToken(userId: string): Promise<string | null>;
}

export type CookSignInResult =
  | { status: "ok"; tokenHash: string; device?: string }
  | { status: "bad_request" | "too_many" | "wrong" | "locked" | "admin_reset" | "inactive" | "not_ready" };

export async function cookSignIn(port: CookSignInPort, body: unknown, address: string): Promise<CookSignInResult> {
  const { name, pin, device } = (typeof body === "object" && body !== null ? body : {}) as { name?: unknown; pin?: unknown; device?: unknown };
  if (typeof name !== "string" || typeof pin !== "string" || !name.trim() || name.trim().length > 40 || !/^\d{4}$/.test(pin)) return { status: "bad_request" };
  const phone = typeof device === "string" && /^[0-9a-f]{64}$/.test(device) ? device : null;
  if (!(await port.allow(address, phone))) return { status: "too_many" };
  const check = await port.checkPin(name.trim(), pin, phone);
  if (!check.ok) return { status: check.reason };
  const tokenHash = await port.makeToken(check.userId);
  if (!tokenHash) return { status: "not_ready" };
  const key = check.knownPhone ? null : await port.rememberPhone(check.userId);
  return key ? { status: "ok", tokenHash, device: key } : { status: "ok", tokenHash };
}

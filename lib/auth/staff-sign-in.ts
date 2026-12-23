/** Spec 028: staff sign in with an emailed link and then an authenticator code. Pure: the server passes the port in. */
export const LINK_REPLY = "If that address belongs to a staff member, a sign-in link is on its way. It works once.";

export interface StaffLinkPort {
  /** False when this key has been used too often in the window. */
  allow(key: string, max: number, windowSeconds: number): Promise<boolean>;
  /** Server-only: may this address be sent a link, and does the account still have to be made? */
  linkFor(email: string): Promise<"staff" | "invited" | null>;
  send(email: string, createAccount: boolean): Promise<void>;
}

export type LinkResult = { message: string } | { error: string };

/** AC-ASI-02, 03, 05: the reply is the same whoever the address belongs to and however often it is asked. */
export async function requestLink(port: StaffLinkPort, typed: string, network: string): Promise<LinkResult> {
  const email = typed.trim().toLowerCase();
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter your email address." };
  // the network first, so one network cannot use up an address's tries after it has been stopped itself
  if ((await port.allow(`admin-link-net:${network}`, 20, 3600)) && (await port.allow(`admin-link:${email}`, 5, 3600))) {
    const kind = await port.linkFor(email);
    if (kind) await port.send(email, kind === "invited");
  }
  return { message: LINK_REPLY };
}

export interface StaffState { signedIn: boolean; staff: boolean; expired: boolean; passed: boolean; hasFactor: boolean }
export type StaffStep = "email" | "not_staff" | "expired" | "setup" | "code" | "done";

export function staffStep(s: StaffState): StaffStep {
  if (!s.signedIn) return "email";
  if (s.expired) return "expired";
  if (!s.staff) return "not_staff";
  if (s.passed) return "done";
  return s.hasFactor ? "code" : "setup";
}

export interface StaffPasswordPort {
  allow: StaffLinkPort["allow"];
  /** True when the password was right; a first-step session now exists. */
  signIn(email: string, password: string): Promise<boolean>;
  isStaff(): Promise<boolean>;
  signOut(): Promise<void>;
}

const NO_MATCH = "That email and password did not work.";

/** AC-ASI-15: the password replaces the emailed link only. The authenticator code still follows. */
export async function passwordSignIn(port: StaffPasswordPort, typed: string, password: string, network: string): Promise<{ ok: true } | { error: string }> {
  const email = typed.trim().toLowerCase();
  if (!email || !password || email.length > 254 || password.length > 200) return { error: "Enter your email and password." };
  if (!(await port.allow(`admin-pw-net:${network}`, 20, 3600)) || !(await port.allow(`admin-pw:${email}`, 5, 900))) {
    return { error: "Too many tries. Wait 15 minutes and try again." };
  }
  if (!(await port.signIn(email, password))) return { error: NO_MATCH };
  if (await port.isStaff()) return { ok: true };
  await port.signOut();
  return { error: NO_MATCH };
}

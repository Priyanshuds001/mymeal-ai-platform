import { describe, expect, it } from "vitest";
import { LINK_REPLY, passwordSignIn, requestLink, staffStep, type StaffLinkPort, type StaffPasswordPort } from "./staff-sign-in";

type Fake = StaffLinkPort & { sent: [string, boolean][]; keys: [string, number, number][] };
const port = (over: Partial<StaffLinkPort> = {}): Fake => {
  const p: Fake = {
    sent: [],
    keys: [],
    allow: async (key, max, seconds) => (p.keys.push([key, max, seconds]), true),
    linkFor: async () => "staff",
    send: async (email, create) => void p.sent.push([email, create]),
    ...over,
  };
  return p;
};

describe("asking for a sign-in link (AC-ASI-02, 03, 05)", () => {
  it("sends to staff without creating an account, and creates one only for an invite", async () => {
    const staff = port();
    await requestLink(staff, " Asha@Example.COM ", "ip1");
    expect(staff.sent).toEqual([["asha@example.com", false]]);
    const invited = port({ linkFor: async () => "invited" });
    await requestLink(invited, "new@example.com", "ip1");
    expect(invited.sent).toEqual([["new@example.com", true]]);
  });
  it("gives the same reply to any address, and sends nothing to a stranger", async () => {
    const stranger = port({ linkFor: async () => null });
    expect(await requestLink(stranger, "who@example.com", "ip1")).toEqual(await requestLink(port(), "asha@example.com", "ip1"));
    expect(stranger.sent).toEqual([]);
  });
  it("limits 5 an hour for an address and 20 for a network, with the same reply", async () => {
    const p = port();
    await requestLink(p, "asha@example.com", "ip1");
    expect(p.keys).toEqual([["admin-link-net:ip1", 20, 3600], ["admin-link:asha@example.com", 5, 3600]]);
    const full = port({ allow: async () => false });
    expect(await requestLink(full, "asha@example.com", "ip1")).toEqual({ message: LINK_REPLY });
    expect(full.sent).toEqual([]);
  });
  it("asks for an email address when the text is not one", async () => {
    const p = port();
    expect(await requestLink(p, "asha", "ip1")).toEqual({ error: "Enter your email address." });
    expect(p.keys).toEqual([]);
  });
});

describe("what the sign-in page shows (AC-ASI-07, 10, 11)", () => {
  const staff = { signedIn: true, staff: true, expired: false, passed: false, hasFactor: true };
  it.each([
    [{ ...staff, signedIn: false }, "email"],
    [{ ...staff, staff: false }, "not_staff"],
    [{ ...staff, hasFactor: false }, "setup"],
    [staff, "code"],
    [{ ...staff, passed: true }, "done"],
    [{ ...staff, passed: true, expired: true }, "expired"],
  ] as const)("%o gives %s", (state, step) => expect(staffStep(state)).toBe(step));
});

describe("signing in with a password (AC-ASI-15)", () => {
  const passwords = (over: Partial<StaffPasswordPort> = {}) => {
    const p: StaffPasswordPort & { keys: [string, number, number][]; tried: string[]; out: number } = {
      keys: [] as [string, number, number][],
      tried: [] as string[],
      out: 0,
      allow: async (key, max, seconds) => (p.keys.push([key, max, seconds]), true),
      signIn: async (email) => (p.tried.push(email), true),
      isStaff: async () => true,
      signOut: async () => void p.out++,
      ...over,
    };
    return p;
  };
  const no = { error: "That email and password did not work." };

  it("lets staff through to the code, with tries limited", async () => {
    const p = passwords();
    expect(await passwordSignIn(p, " Asha@Example.COM ", "secret", "ip1")).toEqual({ ok: true });
    expect(p.tried).toEqual(["asha@example.com"]);
    expect(p.keys).toEqual([["admin-pw-net:ip1", 20, 3600], ["admin-pw:asha@example.com", 5, 900]]);
    expect(p.out).toBe(0);
  });

  it("answers a wrong password and a non-staff account the same way, and keeps no session for the latter", async () => {
    expect(await passwordSignIn(passwords({ signIn: async () => false }), "a@b.co", "x", "ip")).toEqual(no);
    const customer = passwords({ isStaff: async () => false });
    expect(await passwordSignIn(customer, "a@b.co", "x", "ip")).toEqual(no);
    expect(customer.out).toBe(1);
  });

  it("does not try the password once the limit is reached", async () => {
    const p = passwords({ allow: async () => false });
    expect(await passwordSignIn(p, "a@b.co", "x", "ip")).toEqual({ error: "Too many tries. Wait 15 minutes and try again." });
    expect(p.tried).toEqual([]);
  });

  it("asks for both fields", async () => {
    expect(await passwordSignIn(passwords(), "a@b.co", "", "ip")).toEqual({ error: "Enter your email and password." });
  });
});

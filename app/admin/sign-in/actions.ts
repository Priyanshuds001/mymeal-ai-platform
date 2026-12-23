"use server";

import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { demoStaffAllowed, totpCode } from "@/lib/auth/demo-staff";
import { passwordSignIn, requestLink, type StaffLinkPort } from "@/lib/auth/staff-sign-in";
import { adminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/supabase/env";
import { userClient } from "@/lib/supabase/server";

export type LinkState = { message?: string; error?: string };
export type SetupState = { factorId?: string; qr?: string; secret?: string; error?: string };
export type CodeState = { error?: string };

const AGAIN = "Something went wrong. Please try again.";

export async function sendLink(_: LinkState, form: FormData): Promise<LinkState> {
  const h = await headers();
  const network = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const origin = process.env.SITE_URL?.replace(/\/$/, "") || h.get("origin") || "";
  try {
    const db = adminClient();
    const port: StaffLinkPort = {
      async allow(key, max, windowSeconds) {
        const { data, error } = await db.rpc("throttle_hit", { p_key: key, p_max: max, p_window_sec: windowSeconds });
        if (error) throw new Error("throttle failed");
        return (data as { allowed?: boolean } | null)?.allowed !== false;
      },
      async linkFor(email) {
        const { data, error } = await db.rpc("staff_link_for", { p_email: email });
        if (error) throw new Error("lookup failed");
        return data as "staff" | "invited" | null;
      },
      async send(email, createAccount) {
        // after the reply, so a staff address takes no longer to answer than any other. No cookie is set here, for the same reason:
        // the link carries the session in the part of the address after "#", which the browser never sends to a server.
        after(async () => {
          const { url, publishableKey } = publicEnv();
          const mail = createClient(url, publishableKey, { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false } });
          const { error } = await mail.auth.signInWithOtp({ email, options: { shouldCreateUser: createAccount, emailRedirectTo: `${origin}/admin/sign-in/confirm` } });
          if (error) console.error("admin sign-in: the link was not sent:", error.message);
        });
      },
    };
    return await requestLink(port, String(form.get("email") ?? ""), network);
  } catch {
    return { error: AGAIN };
  }
}

/** AC-ASI-15: email and password in place of the emailed link. The page then asks for the authenticator code. */
export async function signInWithPassword(_: CodeState, form: FormData): Promise<CodeState> {
  const network = (await headers()).get("x-nf-client-connection-ip") || "local";
  try {
    const admin = adminClient();
    const db = await userClient();
    const result = await passwordSignIn({
      async allow(key, max, windowSeconds) {
        const { data, error } = await admin.rpc("throttle_hit", { p_key: key, p_max: max, p_window_sec: windowSeconds });
        if (error) throw new Error("throttle failed");
        return (data as { allowed?: boolean } | null)?.allowed !== false;
      },
      async signIn(email, password) {
        const { error } = await db.auth.signInWithPassword({ email, password });
        return !error;
      },
      async isStaff() {
        const { data } = await db.rpc("my_staff_state");
        return (data as { staff?: boolean } | null)?.staff === true;
      },
      async signOut() {
        await db.auth.signOut({ scope: "local" });
      },
    }, String(form.get("email") ?? ""), String(form.get("password") ?? ""), network);
    if ("error" in result) return result;
  } catch {
    return { error: AGAIN };
  }
  redirect("/admin/sign-in");
}

/** The tokens the emailed link brought. They only give a first-step session: staff still need the code. */
export async function keepSession(accessToken: string, refreshToken: string): Promise<CodeState> {
  const db = await userClient();
  const { error } = await db.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) return { error: "That link has been used or has expired." };
  redirect("/admin/sign-in");
}

export async function startSetup(): Promise<SetupState> {
  const db = await userClient();
  const { data: who } = await db.auth.getUser();
  if (!who.user) redirect("/admin/sign-in");
  // a set-up that was started and left unfinished would block a new one
  for (const f of who.user.factors ?? []) if (f.status !== "verified") await db.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: `MyMeal admin ${Date.now()}` });
  if (error || !data) return { error: AGAIN };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function checkCode(_: CodeState, form: FormData): Promise<CodeState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  const factorId = String(form.get("factorId") ?? "");
  if (!/^\d{6}$/.test(code) || !factorId) return { error: "Enter the 6-digit code from your authenticator app." };
  const db = await userClient();
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: "That code did not work. Wait for the next one and try again." };
  const { data: live } = await db.rpc("touch_staff_session");
  if (live !== true) return { error: AGAIN };
  redirect("/admin");
}

/** This computer only: both sign-in steps for the demo account, so no email or authenticator app is needed. */
export async function demoSignIn(): Promise<CodeState> {
  if (!demoStaffAllowed(process.env, (await headers()).get("host"))) return { error: "Demo sign-in is not available." };
  const db = await userClient();
  const failed = { error: "The demo account did not work. Run db/dev/make-demo-admin.mjs again." };
  const { data, error } = await db.auth.signInWithPassword({ email: process.env.DEMO_ADMIN_EMAIL!, password: process.env.DEMO_ADMIN_PASSWORD! });
  const factor = data.user?.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
  if (error || !factor) return failed;
  const code = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totpCode(process.env.DEMO_ADMIN_TOTP!, Date.now()) });
  if (code.error) return failed;
  const { data: live } = await db.rpc("touch_staff_session");
  if (live !== true) return failed;
  redirect("/admin");
}

/** Ends this session only (AC-AUTH-29). */
export async function signOutStaff(): Promise<void> {
  const db = await userClient();
  await db.auth.signOut({ scope: "local" });
  redirect("/admin/sign-in");
}

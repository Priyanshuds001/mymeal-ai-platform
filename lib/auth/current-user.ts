import { redirect } from "next/navigation";
import { userClient } from "../supabase/server";
import { decideAccess } from "./app-access";
import { toSessionUser } from "./session-user";
import type { Area, SessionUser } from "./types";

/**
 * Who is signed in, asked of the database every time (spec 003, part 2b). `auth.getUser()` checks the token with Supabase; the cookie alone
 * is never trusted. This is routing help: the data itself is protected by row-level security. Because a layout does not run again on every
 * client-side move, every page and every server action calls `requireArea` itself, not only the layout.
 */
export async function currentUser(): Promise<{ id: string; session: SessionUser } | null> {
  const db = await userClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  const { data: row } = await db.from("users").select("role, admin_role, active").eq("id", data.user.id).maybeSingle();
  const session = toSessionUser(row);
  return session ? { id: data.user.id, session } : null;
}

/** Spec 028: staff need the authenticator code (AC-ASI-07), and a session unused for 12 hours is over (AC-ASI-10). */
async function requireStaffSession(): Promise<void> {
  const db = await userClient();
  const { data: level } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.currentLevel !== "aal2") redirect("/admin/sign-in");
  const { data: live } = await db.rpc("touch_staff_session");
  if (live !== true) redirect("/admin/sign-in");
}

/** Sends a signed-out, switched-off or wrong-area person away; otherwise returns who they are. */
export async function requireArea(area: Area): Promise<{ id: string; session: SessionUser }> {
  const me = await currentUser();
  const access = decideAccess(me?.session ?? null, area);
  if (!access.allow || !me) redirect(access.allow ? "/sign-in" : access.redirectTo);
  if (area === "admin") await requireStaffSession();
  return me;
}

export const requireCustomer = () => requireArea("customer");

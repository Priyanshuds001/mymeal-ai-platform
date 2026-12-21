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

/** Sends a signed-out, switched-off or wrong-area person away; otherwise returns who they are. */
export async function requireArea(area: Area): Promise<{ id: string; session: SessionUser }> {
  const me = await currentUser();
  const access = decideAccess(me?.session ?? null, area);
  if (!access.allow || !me) redirect(access.allow ? "/sign-in" : access.redirectTo);
  return me;
}

export const requireCustomer = () => requireArea("customer");

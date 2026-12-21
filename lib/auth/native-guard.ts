import { decideAccess } from "./app-access";
import type { Area, SessionUser } from "./types";

export type NativeGate = "loading" | "sign_in" | "allowed" | "wrong_app";

/**
 * AC-NAT-05, 06: what a phone app shows for the person it believes is signed in.
 * `undefined` means the stored session is still being read. A signed-out or switched-off person goes to sign-in; a signed-in person
 * of another role is told this is the wrong app. This is routing help only: the data is protected by row-level security.
 */
export function nativeGate(user: SessionUser | null | undefined, area: Area): NativeGate {
  if (user === undefined) return "loading";
  if (decideAccess(user, area).allow) return "allowed";
  return user === null || !user.active ? "sign_in" : "wrong_app";
}

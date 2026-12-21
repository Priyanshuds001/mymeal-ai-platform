import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requireCustomer } from "@/lib/auth/current-user";
import { signOut } from "../sign-in/actions";

/**
 * Customer screens. A signed-out person never gets past this layout, and every page and server action checks again,
 * because a layout does not run on every client-side move. The sign-in check reads cookies, so it runs inside
 * Suspense after the connection is open, never during prerendering.
 */
async function Gate({ children }: { children: ReactNode }) {
  await connection();
  await requireCustomer();
  return (
    <>
      <form action={signOut} className="mx-auto max-w-2xl px-4 pt-3 text-right">
        <button type="submit" className="text-sm text-neutral-700 underline">Sign out</button>
      </form>
      {children}
    </>
  );
}

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="px-4 py-6 text-center text-sm text-neutral-700">Loading…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

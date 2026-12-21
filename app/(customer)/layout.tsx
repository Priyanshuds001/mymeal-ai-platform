import type { ReactNode } from "react";
import { requireCustomer } from "@/lib/auth/current-user";
import { signOut } from "../sign-in/actions";

/**
 * Customer screens. A signed-out person never gets past this layout, and every page and server action checks again,
 * because a layout does not run on every client-side move. Until the onboarding and plan adapters are wired,
 * the screens still show sample data, and the page says so.
 */
export default async function CustomerLayout({ children }: { children: ReactNode }) {
  await requireCustomer();
  const preview = process.env.NODE_ENV !== "production";
  return (
    <>
      {preview ? (
        <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Preview with sample data. Nothing is saved to a database yet, and it is cleared when the server restarts.
        </p>
      ) : null}
      <form action={signOut} className="mx-auto max-w-2xl px-4 pt-3 text-right">
        <button type="submit" className="text-sm text-neutral-700 underline">Sign out</button>
      </form>
      {children}
    </>
  );
}

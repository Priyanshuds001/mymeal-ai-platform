import type { ReactNode } from "react";

/** Customer screens (onboarding and household). Until the Supabase adapter exists they run on sample data, and the page says so. */
export default function CustomerLayout({ children }: { children: ReactNode }) {
  const preview = process.env.NODE_ENV !== "production";
  return (
    <>
      {preview ? (
        <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Preview with sample data. Nothing is saved to a database yet, and it is cleared when the server restarts.
        </p>
      ) : null}
      {children}
    </>
  );
}

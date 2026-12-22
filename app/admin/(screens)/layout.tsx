import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { Plus_Jakarta_Sans } from "next/font/google";
import { requireArea } from "@/lib/auth/current-user";
import "@/components/admin/admin.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

/** Admin screens. Every page and server action checks again, because a layout does not run on every client-side move. */
async function Gate({ children }: { children: ReactNode }) {
  await connection();
  await requireArea("admin");
  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`adm ${jakarta.variable}`}>
      <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
        <Gate>{children}</Gate>
      </Suspense>
    </div>
  );
}

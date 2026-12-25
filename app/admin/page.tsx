import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { allowedPages } from "@/lib/admin/screens/day";
import { requireStaff } from "@/lib/auth/current-user";

export default function Page() {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <First />
    </Suspense>
  );
}

/** Each role lands on the first page it can open. */
async function First(): Promise<null> {
  await connection();
  const me = await requireStaff();
  redirect(allowedPages(me.session)[0] ?? "/admin/schedule");
}

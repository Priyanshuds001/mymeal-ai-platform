import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddCookScreen } from "@/components/admin/cooks-screens";
import { addCook } from "../../actions";
import { Frame, NoAccess, signedIn } from "../../load";

export const metadata: Metadata = { title: "Add a cook · Admin" };
const ACTIVE = "/admin/cooks";

export default function Page() {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen />
    </Suspense>
  );
}

async function Screen() {
  await connection();
  const { allowed } = await signedIn();
  if (!allowed) return <NoAccess active={ACTIVE} />;
  return (
    <Frame active={ACTIVE}>
      <AddCookScreen add={addCook} />
    </Frame>
  );
}

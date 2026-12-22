import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AssignmentsScreen } from "@/components/admin/assignments-screen";
import { assignmentsView } from "@/lib/admin/screens/views";
import { adminData, Frame, NoAccess, one, type Query } from "../load";

export const metadata: Metadata = { title: "All assignments · Admin" };
const ACTIVE = "/admin/assignments";

export default function Page({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ searchParams }: { searchParams: Query }) {
  await connection();
  const asked = one((await searchParams).tab);
  const tab = asked === "empty" || asked === "ending" ? asked : "all";
  const { data, today } = await adminData();
  if (!data) return <NoAccess active={ACTIVE} />;
  return (
    <Frame active={ACTIVE}>
      <AssignmentsScreen data={assignmentsView(data, today, { tab, q: "" })} tab={tab} />
    </Frame>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { DirectoryScreen } from "@/components/admin/cooks-screens";
import { directoryView, type DirectoryTab } from "@/lib/admin/screens/views";
import { adminData, Frame, NoAccess, one, type Query } from "../load";

export const metadata: Metadata = { title: "Cook directory · Admin" };
const ACTIVE = "/admin/cooks";
const TABS: DirectoryTab[] = ["all", "active", "leave", "paused", "suspended"];

export default function Page({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ searchParams }: { searchParams: Query }) {
  await connection();
  const q = await searchParams;
  const { data, today } = await adminData();
  if (!data) return <NoAccess active={ACTIVE} />;
  const filter = { tab: TABS.find((t) => t === one(q.tab)) ?? "all", area: one(q.area), skill: one(q.skill) };
  return (
    <Frame active={ACTIVE}>
      <DirectoryScreen view={directoryView(data, today, filter)} filter={filter} />
    </Frame>
  );
}

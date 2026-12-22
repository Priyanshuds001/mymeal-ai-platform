import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { VerificationScreen } from "@/components/admin/verification-screen";
import { verificationView, type VerifyTab } from "@/lib/admin/screens/views";
import { review, setCheck } from "../actions";
import { createFromApplication } from "../day-actions";
import { adminData, cookExtras, Frame, NoAccess, one, type Query } from "../load";

export const metadata: Metadata = { title: "Cooks and verification · Admin" };
const ACTIVE = "/admin/verification";
const TABS: VerifyTab[] = ["new", "documents", "background", "trial", "approved", "rejected"];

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
  const { data, db, me } = await adminData();
  if (!data) return <NoAccess active={ACTIVE} />;
  const tab = TABS.find((t) => t === one(q.tab)) ?? "new";
  const view = verificationView(data, { tab, selected: one(q.cook) || null });
  const extras = view.selected ? await cookExtras({ db, me }, data, view.selected.id, createFromApplication) : null;
  return (
    <Frame active={ACTIVE}>
      <VerificationScreen extras={extras} view={view} canReopen={me.session.adminRole === "super_admin"} setCheck={setCheck} review={review} />
    </Frame>
  );
}

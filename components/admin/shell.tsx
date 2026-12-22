import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { C } from "./ui";

/** The side menu of the admin boards. Sections with no address belong to later parts and stay switched off. */
const MENU: ([string, string?] | string)[] = [
  ["Overview", "/admin/overview"], ["Operations today", "/admin/today"],
  "SCHEDULE", ["Schedule", "/admin/schedule"], ["All assignments", "/admin/assignments"], ["Assign a cook", "/admin/assign"],
  "COOKS", ["Cooks and verification", "/admin/verification"], ["Cook directory", "/admin/cooks"], ["Leave and replacement", "/admin/leave"], ["Cook payouts", "/admin/payouts"], ["Cook performance", "/admin/performance"], ["Visit notes", "/admin/visit-notes"],
  "GROCERIES", ["Unavailable items", "/admin/unavailable"],
  "CUSTOMERS", ["Customers", "/admin/customers"], ["Complaints", "/admin/complaints"],
  "SAFETY AND AI", ["Safety log", "/admin/safety"], ["AI monitoring", "/admin/plans"], ["AI configuration", "/admin/ai-config"],
  "PLATFORM", ["Analytics", "/admin/analytics"], ["Settings", "/admin/settings"], ["Admin team and roles", "/admin/team"],
];

const item: CSSProperties = { height: 36, border: "none", borderRadius: 10, background: "none", color: "#E6E8F2", fontSize: 14, textAlign: "left", padding: "0 12px", display: "flex", alignItems: "center", flex: "none" };
const current: CSSProperties = { ...item, background: C.lime, color: C.dark, fontWeight: 700 };

/** Pages that need their own permission. Every other linked page needs the assignment roles, the same as Overview. */
const OWN = ["/admin/overview", "/admin/today", "/admin/complaints", "/admin/safety", "/admin/plans", "/admin/leave", "/admin/payouts", "/admin/changes", "/admin/visit-notes", "/admin/customers", "/admin/unavailable", "/admin/team", "/admin/performance", "/admin/analytics", "/admin/settings", "/admin/ai-config"];

export function Shell({ active, pages, signOut, children }: { active: string; pages?: string[]; signOut?: () => Promise<void>; children: ReactNode }) {
  // a role sees only what it can open (AC-ADS-10); the pages and the database check again
  const opens = (href: string) => !pages || pages.includes(OWN.includes(href) ? href : "/admin/overview");
  const menu = MENU.filter((m) => typeof m === "string" || !m[1] || opens(m[1]));
  return (
    <>
      <aside style={{ flex: "0 0 232px", boxSizing: "border-box", background: C.dark, color: "#fff", padding: "20px 16px", display: "flex", flexDirection: "column", gap: 1 }}>
        <div style={{ fontWeight: 800, fontSize: 18, padding: "0 8px 12px" }}>MyMeal AI <span style={{ fontWeight: 500, color: C.onDark }}>Admin</span></div>
        {menu.map((m) =>
          typeof m === "string" ? (
            <div key={m} style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".6px", color: C.onDark, padding: "8px 12px 2px" }}>{m}</div>
          ) : m[1] ? (
            <Link key={m[0]} href={m[1]} style={m[1] === active ? current : item} aria-current={m[1] === active ? "page" : undefined}>{m[0]}</Link>
          ) : (
            <button key={m[0]} type="button" disabled title="Not available yet" style={item}>{m[0]}</button>
          ),
        )}
        {signOut ? (
          <form action={signOut} style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
            <button type="submit" style={item}>Sign out</button>
          </form>
        ) : null}
      </aside>
      {children}
    </>
  );
}

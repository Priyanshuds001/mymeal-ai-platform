"use client";

import Link from "next/link";
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { C } from "./ui";

/** The side menu of the admin boards. Sections with no address belong to later parts and stay switched off. */
const MENU: ([string, string?] | string)[] = [
  "OVERVIEW", ["Overview", "/admin/overview"], ["Operations today", "/admin/today"],
  "SCHEDULE", ["Schedule", "/admin/schedule"], ["All assignments", "/admin/assignments"], ["Assign a cook", "/admin/assign"],
  "COOKS", ["Cooks and verification", "/admin/verification"], ["Cook directory", "/admin/cooks"], ["Leave and replacement", "/admin/leave"], ["Cook payouts", "/admin/payouts"], ["Cook performance", "/admin/performance"], ["Visit notes", "/admin/visit-notes"],
  "GROCERIES", ["Unavailable items", "/admin/unavailable"],
  "CUSTOMERS", ["Customers", "/admin/customers"], ["Complaints", "/admin/complaints"],
  "SAFETY AND AI", ["Safety log", "/admin/safety"], ["AI monitoring", "/admin/plans"], ["AI configuration", "/admin/ai-config"],
  "PLATFORM", ["Analytics", "/admin/analytics"], ["Settings", "/admin/settings"], ["Admin team and roles", "/admin/team"],
];

const item: CSSProperties = { height: 36, border: "none", borderRadius: 10, background: "none", color: "#E6E8F2", fontSize: 14, textAlign: "left", padding: "0 12px", display: "flex", alignItems: "center", flex: "none" };
const current: CSSProperties = { ...item, background: C.lime, color: C.dark, fontWeight: 700 };

const signOutButton: CSSProperties = { ...item, height: 42, justifyContent: "center", gap: 8, background: "#C4281F", color: "#fff", fontWeight: 700 };

/** Pages that need their own permission. Every other linked page needs the assignment roles, the same as Overview. */
const OWN = ["/admin/overview", "/admin/today", "/admin/complaints", "/admin/safety", "/admin/plans", "/admin/leave", "/admin/payouts", "/admin/changes", "/admin/visit-notes", "/admin/customers", "/admin/unavailable", "/admin/team", "/admin/performance", "/admin/analytics", "/admin/settings", "/admin/ai-config"];

// whether the menu is shrunk, kept in this browser so it stays that way from page to page
const KEY = "admin-menu-shrunk";
const watchers = new Set<() => void>();
const watch = (changed: () => void) => {
  watchers.add(changed);
  return () => void watchers.delete(changed);
};
const isShrunk = () => localStorage.getItem(KEY) === "1";
const setShrunk = (shrunk: boolean) => {
  localStorage.setItem(KEY, shrunk ? "1" : "0");
  watchers.forEach((changed) => changed());
};

export function Shell({ active, pages, signOut, children }: { active: string; pages?: string[]; signOut?: () => Promise<void>; children: ReactNode }) {
  const shrunk = useSyncExternalStore(watch, isShrunk, () => false);
  // a role sees only what it can open (AC-ADS-10); the pages and the database check again
  const opens = (href: string) => !pages || pages.includes(OWN.includes(href) ? href : "/admin/overview");
  // each heading is a dropdown holding the items under it; a heading with nothing this role can open is left out
  const groups: { name: string; items: [string, string?][] }[] = [];
  for (const m of MENU) {
    if (typeof m === "string") groups.push({ name: m, items: [] });
    else if (!m[1] || opens(m[1])) groups[groups.length - 1].items.push(m);
  }
  return (
    <>
      <aside data-open={shrunk ? undefined : ""} style={{ flex: shrunk ? "0 0 60px" : "0 0 232px", boxSizing: "border-box", background: C.dark, color: "#fff", padding: shrunk ? "20px 10px" : "20px 16px", display: "flex", flexDirection: "column", gap: 1, position: "sticky", top: 0, alignSelf: "flex-start", height: "100vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: shrunk ? "0 0 12px" : "0 0 12px 8px" }}>
          {shrunk ? null : <div style={{ fontWeight: 800, fontSize: 18 }}>MyMeal AI <span style={{ fontWeight: 500, color: C.onDark }}>Admin</span></div>}
          <button type="button" onClick={() => setShrunk(!shrunk)} aria-expanded={!shrunk} aria-label={shrunk ? "Show menu" : "Hide menu"} title={shrunk ? "Show menu" : "Hide menu"} style={{ ...item, width: 40, justifyContent: "center", padding: 0 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="M9 4v16" />
              <path d={shrunk ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"} />
            </svg>
          </button>
        </div>
        <div style={{ display: shrunk ? "none" : "flex", flexDirection: "column", gap: 1 }}>
        {groups.filter((g) => g.items.length > 0).map((g) => (
          <details key={g.name} className="menu" open={g.items.some(([, href]) => href === active)}>
            <summary>{g.name}</summary>
            <div style={{ display: "flex", flexDirection: "column", gap: 1, paddingLeft: 8 }}>
              {g.items.map(([label, href]) =>
                href ? (
                  <Link key={label} href={href} style={href === active ? current : item} aria-current={href === active ? "page" : undefined}>{label}</Link>
                ) : (
                  <button key={label} type="button" disabled title="Not available yet" style={item}>{label}</button>
                ),
              )}
            </div>
          </details>
        ))}
        </div>
        {signOut ? (
          <form action={signOut} style={{ marginTop: "auto", paddingTop: 12, display: "flex", flexDirection: "column" }}>
            <button type="submit" aria-label="Sign out" title="Sign out" style={signOutButton}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M16 8l4 4-4 4M20 12H9" />
              </svg>
              {shrunk ? null : "Sign out"}
            </button>
          </form>
        ) : null}
      </aside>
      {children}
    </>
  );
}

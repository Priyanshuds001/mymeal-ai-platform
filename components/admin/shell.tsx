import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { C } from "./ui";

/** The side menu of the admin boards. Sections with no address belong to later parts and stay switched off. */
const MENU: ([string, string?] | string)[] = [
  ["Overview"], ["Operations today"],
  "SCHEDULE", ["Schedule", "/admin/schedule"], ["All assignments", "/admin/assignments"], ["Assign a cook", "/admin/assign"],
  "COOKS", ["Cooks and verification", "/admin/verification"], ["Cook directory", "/admin/cooks"], ["Leave and replacement"], ["Cook payouts"], ["Cook performance"],
  "GROCERIES", ["Unavailable items"],
  "CUSTOMERS", ["Customers"], ["Complaints"],
  "SAFETY AND AI", ["Safety log"], ["AI monitoring"], ["AI configuration"],
  "PLATFORM", ["Analytics"], ["Settings"], ["Admin team and roles"],
];

const item: CSSProperties = { height: 36, border: "none", borderRadius: 10, background: "none", color: "#E6E8F2", fontSize: 14, textAlign: "left", padding: "0 12px", display: "flex", alignItems: "center", flex: "none" };
const current: CSSProperties = { ...item, background: C.lime, color: C.dark, fontWeight: 700 };

export function Shell({ active, children }: { active: string; children: ReactNode }) {
  return (
    <>
      <aside style={{ flex: "0 0 232px", boxSizing: "border-box", background: C.dark, color: "#fff", padding: "20px 16px", display: "flex", flexDirection: "column", gap: 1 }}>
        <div style={{ fontWeight: 800, fontSize: 18, padding: "0 8px 12px" }}>MyMeal AI <span style={{ fontWeight: 500, color: C.onDark }}>Admin</span></div>
        {MENU.map((m) =>
          typeof m === "string" ? (
            <div key={m} style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".6px", color: C.onDark, padding: "8px 12px 2px" }}>{m}</div>
          ) : m[1] ? (
            <Link key={m[0]} href={m[1]} style={m[1] === active ? current : item} aria-current={m[1] === active ? "page" : undefined}>{m[0]}</Link>
          ) : (
            <button key={m[0]} type="button" disabled title="Not available yet" style={item}>{m[0]}</button>
          ),
        )}
      </aside>
      {children}
    </>
  );
}

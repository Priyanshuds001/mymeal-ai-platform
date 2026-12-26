"use client";

import Link from "next/link";
import { useState } from "react";
import type { assignmentsView } from "@/lib/admin/screens/views";
import { button, C, ChipLink, note, Page, small, Tag } from "./ui";

/** The search runs in the browser, so a family's or a cook's name never goes into the address. */
export function AssignmentsScreen({ data, tab }: { data: ReturnType<typeof assignmentsView>; tab: "all" | "empty" | "ending" }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const rows = data.rows.filter((r) => !needle || r.home.toLowerCase().includes(needle) || (r.cook ?? "").toLowerCase().includes(needle));
  return (
    <Page title="All assignments" sub="Every home and meal, who cooks it and when it ends." actions={<Link href="/admin/assign" style={button.primary}>+ Assign a cook</Link>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <ChipLink href="/admin/assignments" on={tab === "all"}>All {data.counts.all}</ChipLink>
        <ChipLink href="/admin/assignments?tab=empty" on={tab === "empty"}>Empty {data.counts.empty}</ChipLink>
        <ChipLink href="/admin/assignments?tab=ending" on={tab === "ending"}>Ending soon {data.counts.ending}</ChipLink>
        <span style={{ flex: 1 }} />
        <input type="search" aria-label="Search home or cook" placeholder="Search home or cook" value={q} onChange={(e) => setQ(e.target.value)}
          style={{ height: 40, borderRadius: 20, background: "#fff", border: `1px solid ${C.line}`, padding: "0 16px", color: C.ink, fontSize: 13, minWidth: 220 }} />
      </div>
      <div className="scroll" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
        <table className="t">
          <thead><tr><th>Home</th><th>Meal</th><th>Cook</th><th>From</th><th>Until</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.householdId}-${r.slot}-${r.openFrom ?? ""}`}>
                <td>{r.home}</td>
                <td>{r.meal}</td>
                <td>{r.cook ?? <Tag>Empty</Tag>}{r.waiting ? <> <Tag tone="amber">Waiting for reply</Tag></> : null}</td>
                <td>{r.from}</td>
                <td>{r.until}</td>
                <td>
                  {r.assignmentId
                    ? <Link href={`/admin/assign?home=${r.householdId}&replace=${r.assignmentId}`} className="plain" style={{ ...button.plain, ...small }}>Change</Link>
                    : <Link href={`/admin/assign?home=${r.householdId}`} className="plain" style={{ ...button.plain, ...small, borderStyle: "dashed" }}>Assign</Link>}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={6} style={{ color: C.muted }}>Nothing to show.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div style={note}>A cook gets a request to accept every new assignment. Empty meals show Assign.</div>
    </Page>
  );
}

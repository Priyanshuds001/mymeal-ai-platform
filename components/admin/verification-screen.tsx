import type { ReactNode } from "react";
import Link from "next/link";
import type { CheckState } from "@/lib/admin/screens/data";
import type { verificationView, VerifyTab } from "@/lib/admin/screens/views";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, ChipLink, input, Later, note, off, Page, Tag, tagStyle, type Tone } from "./ui";

const TABS: [VerifyTab, string][] = [["new", "New"], ["documents", "Documents"], ["background", "Background check"], ["trial", "Trial visit"], ["approved", "Approved"], ["rejected", "Rejected"]];
const STEP_TONE: Record<string, Tone> = { submitted: "grey", documents_checked: "amber", background_check: "amber", approved: "green", rejected: "red" };
const CHECK: Record<CheckState, { tone: Tone; word: string; next: CheckState; dot: [string, string] }> = {
  done: { tone: "green", word: "Done", next: "not_started", dot: ["#437B0C", "none"] },
  in_progress: { tone: "amber", word: "In progress", next: "done", dot: ["#FFF1D6", "2px solid #F5A623"] },
  not_started: { tone: "grey", word: "Not started", next: "in_progress", dot: ["#ECEEF3", "2px solid #B3B8CB"] },
};

export function VerificationScreen({ view, canReopen, setCheck, review, extras }: { view: ReturnType<typeof verificationView>; canReopen: boolean; setCheck: Action; review: Action; extras?: ReactNode }) {
  const s = view.selected;
  return (
    <Page title="Cooks and verification" sub="Check each new cook before they can be assigned to a home.">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {TABS.filter(([tab]) => tab !== "rejected" || view.counts.rejected > 0).map(([tab, label]) => (
          <ChipLink key={tab} href={`/admin/verification?tab=${tab}`} on={view.tab === tab}>{label} {view.counts[tab]}</ChipLink>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ ...card, flex: "1.3 1 460px", alignSelf: "flex-start" }}>
          <CardHead title="Applications" action={<Later style={button.plain}>Export</Later>} />
          <div className="scroll">
            <table className="t">
              <thead><tr><th>Cook</th><th>Applied</th><th>Step</th><th>Checks</th></tr></thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.id} style={r.id === s?.id ? { background: "#F6F7FA" } : undefined}>
                    <td>
                      <Link href={`/admin/verification?tab=${view.tab}&cook=${r.id}`} scroll={false} style={{ display: "flex", alignItems: "center", gap: 10, color: C.ink }}>
                        <Avatar name={r.name} />
                        <span><span style={{ display: "block", fontWeight: 800, fontSize: 14 }}>{r.name}</span><span style={{ display: "block", fontSize: 12, color: C.muted }}>{r.sub}</span></span>
                      </Link>
                    </td>
                    <td>{r.applied}</td>
                    <td><Tag tone={STEP_TONE[r.status]}>{r.step}</Tag></td>
                    <td>{r.done}</td>
                  </tr>
                ))}
                {view.rows.length === 0 ? <tr><td colSpan={4} style={{ color: C.muted }}>No applications at this step.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        {s ? (
          <div key={s.id} style={{ ...card, flex: "1 1 360px", alignSelf: "flex-start" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Avatar name={s.name} size={52} />
              <div><div style={{ fontSize: 20, fontWeight: 800 }}>{s.name}</div><div style={{ fontSize: 13, color: C.muted }}>{s.sub}</div></div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "14px 0 8px" }}>{s.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>
            {s.checks.map((c) => {
              const look = CHECK[c.state];
              return (
                <ActionForm key={c.key} action={setCheck} fields={{ cookId: s.id, check: c.key, state: look.next }} style={{ padding: "10px 0", borderBottom: `1px solid ${C.rule}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ width: 24, height: 24, borderRadius: 12, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", background: look.dot[0], border: look.dot[1], boxSizing: "border-box" }}>
                      {c.state === "done" ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg> : null}
                    </span>
                    <div style={{ flex: 1 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{c.label}</div><div style={{ fontSize: 12, color: C.muted }}>{c.hint}</div></div>
                    <button type="submit" aria-label={`${c.label}: ${look.word}. Change`} style={tagStyle(look.tone)}>{look.word}</button>
                  </div>
                </ActionForm>
              );
            })}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16, alignItems: "flex-start" }}>
              {s.canApprove ? (
                <ActionForm action={review} fields={{ cookId: s.id, to: "approved" }}><button type="submit" style={button.primary}>Approve cook</button></ActionForm>
              ) : (
                <button type="button" disabled style={{ ...button.primary, ...off }}>Approve cook</button>
              )}
              <Later style={button.plain}>Ask for more</Later>
              {s.status !== "rejected" ? (
                <details>
                  <summary style={{ ...button.danger, listStyle: "none", cursor: "pointer" }}>Reject</summary>
                  <ActionForm action={review} fields={{ cookId: s.id, to: "rejected" }} style={{ marginTop: 8 }}>
                    <input name="reason" required aria-label="Reason for rejecting" placeholder="Reason, sent to the cook" style={input} />
                    <button type="submit" style={{ ...button.danger, marginTop: 8 }}>Reject cook</button>
                  </ActionForm>
                </details>
              ) : canReopen ? (
                <ActionForm action={review} fields={{ cookId: s.id, to: "submitted" }}>
                  <input name="reason" required aria-label="Reason for reopening" placeholder="Reason for reopening" style={input} />
                  <button type="submit" className="plain" style={{ ...button.plain, marginTop: 8 }}>Reopen application</button>
                </ActionForm>
              ) : null}
            </div>
            {extras}
            <div style={{ ...note, marginTop: 10 }}>Approve unlocks after every check is done. After approval, choose Create account. The cook appears on the Assign a cook page once their account is made. If you reject, the reason is sent to the cook.</div>
          </div>
        ) : null}
      </div>
    </Page>
  );
}

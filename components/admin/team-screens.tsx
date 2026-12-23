"use client";

import { useState, type CSSProperties } from "react";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, input, Later, Line, note, Page, small, Tag, type Tone } from "./ui";

const muted: CSSProperties = { color: C.muted, fontSize: 14 };
const inline: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };

export interface StaffLine { id: string; name: string; role: string; roleLabel: string; lastActive: string; active: boolean; me: boolean }
export interface Ability { label: string; roles: boolean[] }

export function TeamScreen({ staff, invites, roles, abilities, act }: {
  staff: StaffLine[]; invites: { email: string; role: string; until: string }[]; roles: [string, string][]; abilities: Ability[];
  act: { invite: Action; role: Action; active: Action; reset?: Action };
}) {
  const [inviting, setInviting] = useState(false);
  const options = roles.map(([v, l]) => <option key={v} value={v}>{l}</option>);
  return (
    <Page title="Admin team and roles" sub="Who can do what. Health data is limited to the roles that need it.">
      <div style={card}>
        <CardHead title="Team" action={<button type="button" onClick={() => setInviting((v) => !v)} aria-expanded={inviting} style={{ ...button.primary, ...small }}>Invite a person</button>} />
        {inviting ? (
          <ActionForm action={act.invite} style={{ marginBottom: 12 }}>
            <div style={inline}>
              <input name="email" type="email" required aria-label="Email address" placeholder="Email address" style={{ ...input, width: 280, height: 40 }} />
              <select name="role" aria-label="Role" defaultValue="operations" style={{ ...input, width: 180, height: 40 }}>{options}</select>
              <button className="plain" style={{ ...button.plain, ...small }}>Send invite</button>
            </div>
          </ActionForm>
        ) : null}
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Name</th><th>Role</th><th>Last active</th><th>Status</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {staff.map((m) => (
                <tr key={m.id}>
                  <td>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <Avatar name={m.name} />
                      <div><b>{m.name}</b><div style={{ fontSize: 12, color: C.muted }}>{m.roleLabel}</div></div>
                    </div>
                  </td>
                  <td>
                    {m.me ? m.roleLabel : (
                      <ActionForm key={m.role} action={act.role} fields={{ userId: m.id }}>
                        <div style={inline}>
                          <select name="role" aria-label={`Role for ${m.name}`} defaultValue={m.role} style={{ ...input, width: 160, height: 36 }}>{options}</select>
                          <button className="plain" style={{ ...button.plain, ...small }}>Change</button>
                        </div>
                      </ActionForm>
                    )}
                  </td>
                  <td>{m.lastActive}</td>
                  <td><Tag tone={m.active ? "green" : "amber"}>{m.active ? "Active" : "Inactive"}</Tag></td>
                  <td>
                    {m.me ? <span style={muted}>You</span> : (
                      <ActionForm action={act.active} fields={{ userId: m.id, active: m.active ? "0" : "1" }}>
                        <button style={{ ...(m.active ? button.danger : button.plain), ...small }}>{m.active ? "Turn off" : "Turn on"}</button>
                      </ActionForm>
                    )}
                    {m.me || !act.reset ? null : (
                      <ActionForm action={act.reset} fields={{ userId: m.id }} style={{ marginTop: 6 }}>
                        <button className="plain" style={{ ...button.plain, ...small }}>Reset authenticator</button>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
              {invites.map((i) => (
                <tr key={i.email}>
                  <td><b>{i.email}</b><div style={{ fontSize: 12, color: C.muted }}>Invite open until {i.until}</div></td>
                  <td>{i.role}</td>
                  <td>—</td>
                  <td><Tag tone="grey">Invited</Tag></td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={card}>
        <CardHead title="What each role can do" />
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Can do</th>{roles.map(([v, l]) => <th key={v}>{l}</th>)}</tr></thead>
            <tbody>
              {abilities.map((a) => (
                <tr key={a.label}>
                  <td><b>{a.label}</b></td>
                  {a.roles.map((yes, i) => <td key={i} style={{ color: yes ? "#3F7A0A" : C.muted, fontWeight: 800 }}>{yes ? <span aria-label="Yes">✓</span> : <span aria-label="No">-</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={note}>Role changes need a super admin and are logged. Payments and refunds will get their own role when that section is added.</div>
      </div>
    </Page>
  );
}

export interface OutLine { key: string; item: string; homes: string; swap: string; check: string; answer: { label: string; tone: Tone } }

export function UnavailableScreen({ rows, tiles, preview }: { rows: OutLine[]; tiles: { label: string; value: string; sub: string }[]; preview: string | null }) {
  return (
    <Page title="Unavailable items" sub="Tell customers by WhatsApp when something is not available and what to use instead.">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <div key={t.label} style={{ ...card, flex: "1 1 160px", borderRadius: 18, padding: 16 }}>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{t.label}</div>
            <div style={{ fontSize: 30, fontWeight: 800 }}>{t.value}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{t.sub}</div>
          </div>
        ))}
      </div>
      <div style={card}>
        <CardHead title="Unavailable items" />
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Item</th><th>Homes affected</th><th>Safe swap</th><th>WhatsApp</th><th aria-label="Send" /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td><b>{r.item}</b></td>
                  <td>{r.homes}</td>
                  <td><b>{r.swap}</b><div style={{ fontSize: 12, color: C.muted }}>{r.check}</div></td>
                  <td><Tag tone={r.answer.tone}>{r.answer.label}</Tag></td>
                  <td><Later style={{ ...button.plain, ...small }}>Send on WhatsApp</Later></td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={5} style={muted}>Nothing is marked unavailable.</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div style={note}>Items come from cooks (stock check) and from customers. A swap is checked against every person in the home before it is offered.</div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <div style={{ ...card, flex: "1 1 320px" }}>
          <CardHead title="WhatsApp message" />
          {preview ? <div style={{ background: "#EAF4D9", borderRadius: 14, padding: 14, fontSize: 14 }}>{preview}</div> : <div style={muted}>A preview shows here when a swap is waiting.</div>}
          <div style={note}>WhatsApp is not connected yet, so nothing is sent from here. Homes see the same question in their app.</div>
        </div>
        <div style={{ ...card, flex: "1 1 320px" }}>
          <CardHead title="How it works" />
          <Line label="Reply YES">The swap is added to the plan and the list</Line>
          <Line label="Reply NO">The home keeps the item</Line>
          <Line label="No WhatsApp">The home answers in the app</Line>
        </div>
      </div>
    </Page>
  );
}

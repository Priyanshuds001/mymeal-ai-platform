import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { CheckState } from "@/lib/admin/screens/data";
import type { directoryView, DirectoryTab, profileView } from "@/lib/admin/screens/views";
import { ActionForm, type Action } from "./action-form";
import { PinField } from "./pin-field";
import { Avatar, button, C, card, CardHead, chip, ChipLink, darkCard, fieldLabel, input, Later, Line, note, Page, small, Tag, type Tone } from "./ui";

const STATE_TONE: Record<string, Tone> = { Active: "green", Paused: "blue", Suspended: "red" };
const DOC: Record<CheckState, [Tone, string]> = { done: ["green", "Verified"], in_progress: ["amber", "In progress"], not_started: ["grey", "Not started"] };
const TABS: [DirectoryTab, string][] = [["all", "All"], ["active", "Active"], ["leave", "On leave"], ["paused", "Paused"], ["suspended", "Suspended"]];
export const SKILLS = ["North Indian", "Low oil", "Allergy-aware", "Diabetes-friendly", "Jain", "Upvas cooking"];

type Filter = { tab: DirectoryTab; area: string; skill: string };
const href = (f: Filter) => {
  const q = new URLSearchParams(Object.entries(f).filter(([key, v]) => v && !(key === "tab" && v === "all")));
  return q.size ? `/admin/cooks?${q}` : "/admin/cooks";
};
/** "Area: all" steps through the areas, then back to all. */
const after = (list: string[], current: string) => ["", ...list][(["", ...list].indexOf(current) + 1) % (list.length + 1)];

export function DirectoryScreen({ view, filter }: { view: ReturnType<typeof directoryView>; filter: Filter }) {
  return (
    <Page title="Cook directory" sub="Every approved cook, where they work and how they are doing." actions={<Link href="/admin/cooks/new" style={button.primary}>Add a cook</Link>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {TABS.map(([tab, label]) => <ChipLink key={tab} href={href({ ...filter, tab })} on={filter.tab === tab}>{label} {view.counts[tab]}</ChipLink>)}
        <span style={{ flex: 1 }} />
        <Link href={href({ ...filter, area: after(view.areas, filter.area) })} style={chip(false)}>Area: {filter.area || "all"}</Link>
        <Link href={href({ ...filter, skill: after(view.skills, filter.skill) })} style={chip(false)}>Skill: {filter.skill || "all"}</Link>
      </div>
      <div className="scroll">
        <table className="t">
          <thead><tr><th>Cook</th><th>Homes</th><th>Visits this week</th><th>Rating</th><th>Skills</th><th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Avatar name={r.name} />
                    <div><div style={{ fontWeight: 800, fontSize: 14 }}>{r.name}</div><div style={{ fontSize: 12, color: C.muted }}>{r.area}</div></div>
                  </div>
                </td>
                <td>{r.homes}</td>
                <td>{r.visits}</td>
                <td>—</td>
                <td><span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>{r.skills.map((s) => <Tag key={s}>{s}</Tag>)}</span></td>
                <td><Tag tone={STATE_TONE[r.status]}>{r.status}</Tag></td>
                <td><Link href={`/admin/cooks/${r.id}`} className="plain" style={{ ...button.plain, ...small }}>Open</Link></td>
              </tr>
            ))}
            {view.rows.length === 0 ? <tr><td colSpan={7} style={{ color: C.muted }}>No cooks here.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

export interface ProfileActions {
  resetPin: Action;
  setActive: Action;
  remove: Action;
  stop: Action;
  save: Action;
}

const dashedInput: CSSProperties = { height: 36, borderRadius: 18, border: "1.5px dashed #B3B8CB", background: "#fff", color: C.ink, fontWeight: 600, fontSize: 13, padding: "0 14px", width: 130 };

/** Chips for what is saved, a dashed box to add one more. Unticking a chip removes it on save. */
function ChipList({ name, values, options = [], add }: { name: string; values: string[]; options?: string[]; add: string }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {[...new Set([...options, ...values])].map((v) => <label key={v} className="chip"><input type="checkbox" name={name} value={v} defaultChecked={values.includes(v)} />{v}</label>)}
      <input name={`${name}New`} aria-label={add} placeholder={add} maxLength={40} style={dashedInput} />
    </div>
  );
}

export function ProfileScreen({ view, pinChanged, panel, others, actions, extras }: {
  /** Uploaded documents and, for an applicant, the account step. */
  extras?: ReactNode;
  view: NonNullable<ReturnType<typeof profileView>>;
  pinChanged: string | null;
  panel: "pin" | "delete" | null;
  /** Cooks who can take over, for the delete panel. */
  others: { id: string; name: string }[];
  actions: ProfileActions;
}) {
  const self = `/admin/cooks/${view.id}`;
  const stat = (label: string, value: string | number) => <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}><span style={{ color: C.onDark }}>{label}</span><b>{value}</b></div>;
  const pillSmall = { ...button.plain, ...small };
  return (
    <Page title={`Cook: ${view.name}`} sub="Account, photo, special dishes and where they cook." actions={<Link href="/admin/cooks" className="plain" style={button.plain}>Back to directory</Link>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ ...darkCard, flex: "1 1 300px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 64, height: 64, borderRadius: 32, background: "#1C1F36", color: C.lime, fontWeight: 800, fontSize: 26, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{view.name.slice(0, 1)}</span>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{view.name}</div>
              <div style={{ fontSize: 13, color: C.onDark }}>{[view.area, `joined ${view.joined}`].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><Later style={pillSmall}>Change photo</Later><Later style={pillSmall}>Remove photo</Later></div>
          {stat("Status", view.status)}
          {stat("Rating", "—")}
          {stat("On time", "—")}
          {stat("Visits this week", view.visits)}
          {stat("Pay this week", "—")}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><Later style={button.plain}>Message</Later><Later style={button.plain}>Pause</Later></div>
        </div>
        <div style={{ flex: "2 1 540px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={card}>
            <CardHead title="Account" />
            <Line label="Sign-in">Name and 4-digit PIN</Line>
            <Line label="PIN changed">{pinChanged ?? "Never"}</Line>
            <Line label="Phone">{view.phone || "—"}</Line>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12, alignItems: "flex-start" }}>
              <Link href={`${self}?panel=pin`} scroll={false} style={button.dark}>Reset PIN</Link>
              <ActionForm action={actions.setActive} fields={{ cookId: view.id, active: view.status === "Paused" ? "1" : "0" }}>
                <button type="submit" className="plain" style={button.plain}>{view.status === "Paused" ? "Turn on" : "Turn off"}</button>
              </ActionForm>
              <Link href={`${self}?panel=delete`} scroll={false} style={button.danger}>Delete</Link>
            </div>
            {panel === "pin" ? (
              <ActionForm action={actions.resetPin} fields={{ cookId: view.id }} style={{ marginTop: 12, maxWidth: 360 }}>
                <span style={fieldLabel}>New 4-digit PIN</span>
                <PinField />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button type="submit" style={button.primary}>Save new PIN</button><Link href={self} scroll={false} className="plain" style={button.plain}>Close</Link></div>
              </ActionForm>
            ) : null}
            {panel === "delete" ? (
              <ActionForm action={actions.remove} fields={{ cookId: view.id }} style={{ marginTop: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>Delete {view.name}?</div>
                {view.homes.length ? <div style={note}>Pick who takes over each home first.</div> : null}
                {view.homes.map((h) => (
                  <label key={h.assignmentId} style={{ display: "block", marginTop: 8 }}>
                    <span style={fieldLabel}>{h.home} · {h.meals}</span>
                    <select name={`replace:${h.assignmentId}`} required style={input}>
                      <option value="">Choose a replacement</option>
                      {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                ))}
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button type="submit" style={button.danger}>Delete cook</button><Link href={self} scroll={false} className="plain" style={button.plain}>Keep</Link></div>
              </ActionForm>
            ) : null}
            <div style={note}>Turn off: they cannot sign in and their logs are kept. Delete: their upcoming meals are taken off the schedule first, and you pick replacements.</div>
          </div>
          <ActionForm action={actions.save} fields={{ cookId: view.id }}>
            <div style={card}>
              <CardHead title="Special dishes" />
              <ChipList name="specialDishes" values={view.specialDishes} add="Add a dish" />
              <div style={note}>The AI planner suggests these sometimes, when they fit the home.</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 14 }}>
                <label style={{ flex: "1 1 200px" }}><span style={fieldLabel}>Area</span><input name="area" defaultValue={view.area} maxLength={60} style={input} /></label>
                <label style={{ flex: "2 1 260px" }}><span style={fieldLabel}>Also travels to (separate with commas)</span><input name="travelAreas" defaultValue={view.travelAreas.join(", ")} maxLength={200} style={input} /></label>
              </div>
              <button type="submit" className="plain" style={{ ...button.plain, marginTop: 12 }}>Save</button>
            </div>
          </ActionForm>
          <div style={card}>
            <CardHead title="Where they cook" action={<Link href="/admin/assign" style={{ ...button.primary, ...small }}>Assign to a home</Link>} />
            <div className="scroll">
              <table className="t">
                <thead><tr><th>Home</th><th>Meals</th><th>Until</th><th aria-label="Actions" /></tr></thead>
                <tbody>
                  {view.homes.map((h) => (
                    <tr key={h.assignmentId}>
                      <td>{h.home}</td>
                      <td>{h.meals}</td>
                      <td>{h.until}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Link href={`/admin/assign?home=${h.householdId}&replace=${h.assignmentId}`} style={pillSmall}>Change</Link>
                          <ActionForm action={actions.stop} fields={{ assignmentId: h.assignmentId }}><button type="submit" style={{ ...button.danger, ...small }}>Stop after today</button></ActionForm>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {view.homes.length === 0 ? <tr><td colSpan={4} style={{ color: C.muted }}>No homes yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div style={card}>
            <CardHead title="Documents" />
            <table className="t">
              <thead><tr><th>Document</th><th>Valid to</th><th>Status</th></tr></thead>
              <tbody>
                {view.documents.map((d) => <tr key={d.label}><td>{d.label}</td><td>n/a</td><td><Tag tone={DOC[d.state][0]}>{DOC[d.state][1]}</Tag></td></tr>)}
              </tbody>
            </table>
            {extras}
          </div>
        </div>
      </div>
    </Page>
  );
}

export function AddCookScreen({ add }: { add: Action }) {
  const field: CSSProperties = { flex: "1 1 200px", minWidth: 0 };
  return (
    <Page title="Add a cook" sub="A name and a 4-digit PIN is enough to start. The rest can wait.">
      <ActionForm action={add} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={card}>
          <CardHead title="New cook" />
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ width: 84, height: 84, borderRadius: 42, background: C.rule, display: "flex", alignItems: "center", justifyContent: "center", color: C.muted, fontSize: 28 }}>+</span>
            <div>
              <Later style={button.plain}>Add a photo</Later>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>Shown to homes and in the cook app. Optional.</div>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 14 }}>
            <label style={field}><span style={fieldLabel}>Name</span><input name="name" required maxLength={40} autoComplete="off" style={input} /></label>
            <label style={field}><span style={fieldLabel}>Phone number</span><input name="phone" type="tel" placeholder="+91" autoComplete="off" style={input} /></label>
            <div style={field}><span style={fieldLabel}>4-digit PIN</span><PinField /></div>
          </div>
        </div>
        <div style={card}>
          <CardHead title="Where and how" />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
            <label style={field}><span style={fieldLabel}>Area</span><input name="area" maxLength={60} style={input} /></label>
            <label style={field}><span style={fieldLabel}>Language</span><select name="language" defaultValue="Marathi" style={input}><option>Marathi</option><option>Hindi</option><option>English</option></select></label>
          </div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 800, margin: "4px 0 8px" }}>Skills</div>
          <ChipList name="skills" values={[]} options={SKILLS} add="Add a skill" />
          <div style={{ fontSize: 14, fontWeight: 800, margin: "14px 0 8px" }}>Special dishes <span style={{ fontSize: 12, fontWeight: 500, color: C.muted }}>the AI planner suggests these sometimes</span></div>
          <ChipList name="specialDishes" values={[]} add="Add a dish" />
          <div style={note}>Give the PIN to the cook in person. They can sign in with their name and PIN, and you can reset it any time.</div>
          <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
            <button type="submit" style={button.primary}>Add cook</button>
            <Link href="/admin/cooks" className="plain" style={button.plain}>Cancel</Link>
          </div>
        </div>
      </ActionForm>
    </Page>
  );
}

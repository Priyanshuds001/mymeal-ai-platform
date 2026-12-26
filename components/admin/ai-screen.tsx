import type { CSSProperties, ReactNode } from "react";
import type { PlanLimits } from "@/lib/domain/targets";
import { ActionForm, type Action } from "./action-form";
import { button, C, card, CardHead, input, note, Page, Tag } from "./ui";

export type AiConfig = PlanLimits & {
  generation: boolean;
  modelPlanner: boolean;
  trialDays: number;
  latest: { engine: string; prompt: string; at: string } | null;
  /** Calls to the AI in the last 7 days. After a failed one the standard planner makes the plan. */
  calls: { total: number; failed: number; lastFailure: string | null };
};

const box: CSSProperties = { ...input, width: 90, height: 34, textAlign: "right" };

function Row({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${C.rule}` }}>
      <div>
        <b style={{ fontSize: 14 }}>{title}</b>
        <div style={{ fontSize: 12, color: C.muted }}>{sub}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>{children}</div>
    </div>
  );
}

/** A switch that only shows how things are; nothing on this screen can change it. */
const Fixed = ({ on, label }: { on: boolean; label: string }) => <input type="checkbox" role="switch" className="sw" checked={on} disabled readOnly aria-label={label} />;

const RULES: [string, string, boolean][] = [
  ["Never include a listed allergen", "Applies to every person in the home", true],
  ["Block medicine and food conflicts", "No signed list yet. Every plan with a medicine goes to a dietitian.", false],
  ["Extra safety checks for children and conditions", "A dietitian checks plans for children, pregnancy and listed conditions", true],
  ["Fasting day for a child", "A child's plan, fasting or not, goes to a dietitian first", true],
];
const made = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function Calls({ total, failed, lastFailure }: AiConfig["calls"]) {
  if (!failed) return <div style={note}>{total ? `${total} calls in the last 7 days, all answered.` : "No calls in the last 7 days."}</div>;
  return (
    <div role="alert" style={{ ...note, color: C.ink, fontWeight: 700 }}>
      {`${failed} of ${total} calls failed in the last 7 days${lastFailure ? `, the last on ${made(lastFailure)}` : ""}. Those plans came from the standard planner. Check the Groq key on the server.`}
    </div>
  );
}

export function AiScreen({ config, onSave }: { config: AiConfig; onSave: Action }) {
  const number = (name: string, value: number, min: number, max: number, step: number, label: string) => (
    <input form="ai" name={name} type="number" min={min} max={max} step={step} required defaultValue={value} aria-label={label} style={box} />
  );
  const latest = config.latest;
  const versions: [string, string][] = [
    ["Plan generation model", latest?.engine ?? "No plan yet"], ["Plan prompt", latest?.prompt ?? "No plan yet"],
  ];
  return (
    <Page title="AI configuration" sub="Set what the AI is allowed to do and how it is tuned." actions={<button type="submit" form="ai" style={button.dark}>Save changes</button>}>
      {/* the limits and the switch below belong to this form */}
      <ActionForm id="ai" action={onSave}>{null}</ActionForm>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <section style={{ ...card, flex: "1 1 400px" }}>
          <CardHead title="Hard safety rules" action={<Tag tone="green">Cannot be switched off</Tag>} />
          {RULES.map(([title, sub, on]) => <Row key={title} title={title} sub={sub}><Fixed on={on} label={title} /></Row>)}
          <div style={note}>Changing a limit is logged and needs a Super admin.</div>
        </section>
        <section style={{ ...card, flex: "1 1 360px" }}>
          <CardHead title="Limits and defaults" />
          <Row title="Lowest daily calories" sub="Female and male. Plans never go below this">
            {number("female", config.minKcalFemale, 1200, 2000, 1, "Lowest daily calories, female")}
            {number("male", config.minKcalMale, 1500, 2500, 1, "Lowest daily calories, male")}
          </Row>
          <Row title="Weight change pace limit" sub="kg per week">{number("pace", config.maxPace, 0.25, 0.75, 0.05, "Weight change pace limit")}</Row>
          <Row title="Fast pace needs review above" sub="kg per week">{number("review", config.reviewAbove, 0, 0.5, 0.05, "Review above this pace")}</Row>
          <Row title="Meals the AI can repeat" sub="In one week"><b style={{ fontSize: 14 }}>None</b></Row>
          <Row title="Free trial length" sub="Days">{number("trialDays", config.trialDays, 1, 60, 1, "Free trial days")}</Row>
          <div style={note}>A limit can only be made stricter than the built-in value. A dietitian has not confirmed these values yet.</div>
        </section>
      </div>
      <section style={card}>
        <CardHead title="AI features" />
        <Row title="Weekly meal plan generation" sub="Creates the plan each week">
          <input form="ai" key={String(config.generation)} type="checkbox" role="switch" className="sw" name="generation" defaultChecked={config.generation} aria-label="Weekly meal plan generation" />
        </Row>
        <Row title="AI model planning" sub="Groq drafts plans for homes that agreed. Needs the Groq key on the server">
          <input form="ai" key={String(config.modelPlanner)} type="checkbox" role="switch" className="sw" name="modelPlanner" defaultChecked={config.modelPlanner} aria-label="AI model planning" />
        </Row>
        <Calls {...config.calls} />
      </section>
      <section style={card}>
        <CardHead title="Model and prompts" />
        <div className="scroll" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
          <table className="t">
            <thead><tr><th>Item</th><th>Live version</th><th>Changed</th><th>By</th></tr></thead>
            <tbody>{versions.map(([item, version]) => <tr key={item}><td>{item}</td><td>{version}</td><td>—</td><td>—</td></tr>)}</tbody>
          </table>
        </div>
        <div style={note}>{latest ? `Versions are taken from the newest plan, made ${made(latest.at)}. ` : ""}A new version goes live with a release of the platform.</div>
      </section>
    </Page>
  );
}

import Link from "next/link";
import { linePoints, type RangeKey } from "@/lib/admin/analytics";
import { button, C, card, CardHead, chip, note, Page, small } from "./ui";

export interface Bar { label: string; value: number; shown: string }
export interface AreaRow { area: string; households: number; cooks: number; late: string; rating: string }

const RANGES: [RangeKey, string][] = [["month", "Last 30 days"], ["quarter", "Quarter"], ["year", "Year"]];

/** One series, so no legend: each bar carries its own number and week, and the current one is darker. */
function Bars({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <div role="img" aria-label={`${label}: ${bars.map((b) => `${b.label} ${b.value}`).join(", ")}`} style={{ display: "flex", justifyContent: "space-around", alignItems: "flex-end", gap: 12, height: 150 }}>
      {bars.map((b, i) => (
        <div key={b.label} title={`${b.label}: ${b.value}`} style={{ flex: "0 1 60px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
          <b style={{ fontSize: 11 }}>{b.shown}</b>
          <div style={{ width: "100%", height: `${(b.value / max) * 75}%`, minHeight: b.value ? 4 : 0, borderRadius: "4px 4px 0 0", background: i === bars.length - 1 ? "#4E8A0E" : "#5EA318", margin: "4px 0 6px" }} />
          <span style={{ fontSize: 11, color: C.muted }}>{b.label}</span>
        </div>
      ))}
    </div>
  );
}

function Line({ bars, label }: { bars: Bar[]; label: string }) {
  const points = linePoints(bars.map((b) => b.value), 420, 60);
  return (
    <svg role="img" aria-label={`${label}: ${bars.map((b) => `${b.label} ${b.value}`).join(", ")}`} viewBox="-30 -30 480 130" style={{ width: "100%", height: "auto" }}>
      <polyline points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#4E8A0E" strokeWidth={2} />
      {points.map((p, i) => (
        <g key={bars[i].label}>
          <circle cx={p.x} cy={p.y} r={4} fill="#4E8A0E" stroke="#fff" strokeWidth={2}><title>{`${bars[i].label}: ${bars[i].value}`}</title></circle>
          <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize={11} fontWeight={700} fill={C.ink}>{bars[i].shown}</text>
          <text x={p.x} y={90} textAnchor="middle" fontSize={11} fill={C.muted}>{bars[i].label}</text>
        </g>
      ))}
    </svg>
  );
}

export function AnalyticsScreen({ range, tiles, weeks, months, areas }: {
  range: RangeKey; tiles: { label: string; value: string; sub: string }[]; weeks: Bar[]; months: Bar[]; areas: AreaRow[];
}) {
  return (
    <Page title="Analytics" sub="How the business is doing: growth, quality and retention."
      actions={<>{RANGES.map(([key, label]) => <Link key={key} href={key === "month" ? "/admin/analytics" : `/admin/analytics?range=${key}`} aria-current={range === key ? "page" : undefined} style={{ ...chip(range === key), textDecoration: "none" }}>{label}</Link>)}</>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <div key={t.label} style={{ ...card, flex: "1 1 136px", borderRadius: 18, padding: 16 }}>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{t.label}</div>
            <div style={{ fontSize: 30, fontWeight: 800 }}>{t.value}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{t.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <div style={{ ...card, flex: "1 1 400px", minWidth: 0 }}>
          <CardHead title="Meals served per week" />
          <Bars bars={weeks} label="Meals served per week" />
        </div>
        <div style={{ ...card, flex: "1 1 400px", minWidth: 0 }}>
          <CardHead title="Active households" />
          <Line bars={months} label="Homes served each month" />
          <div style={note}>Homes served at least one meal in each month. This month is not over yet.</div>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <div style={{ ...card, flex: "1 1 400px", minWidth: 0 }}>
          <CardHead title="By area" action={<Link href="/admin/settings" style={{ ...button.plain, ...small }}>Open settings</Link>} />
          <div className="scroll" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
            <table className="t">
              <thead><tr><th>Area</th><th>Households</th><th>Cooks</th><th>Late visits</th><th>Rating</th></tr></thead>
              <tbody>
                {areas.map((a) => <tr key={a.area}><td>{a.area}</td><td>{a.households}</td><td>{a.cooks}</td><td>{a.late}</td><td>{a.rating}</td></tr>)}
                {areas.length === 0 ? <tr><td colSpan={5} style={{ color: C.muted }}>No active home or cook yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ ...card, flex: "1 1 400px", minWidth: 0 }}>
          <CardHead title="Why customers leave" />
          <div style={{ color: C.muted, fontSize: 14 }}>Not collected yet. No cancel reason is asked of customers today.</div>
        </div>
      </div>
    </Page>
  );
}

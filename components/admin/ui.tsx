import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

/** The design's own pieces, with the values the boards use. */
export const C = { ink: "#12142A", dark: "#0E1020", muted: "#5E637A", line: "#E4E6EE", rule: "#ECEEF3", border: "#CFD3E0", green: "#437B0C", lime: "#5FA21A", onDark: "#A9AEC4" };

const pill: CSSProperties = { height: 40, borderRadius: 20, fontWeight: 700, fontSize: 13, padding: "0 18px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", justifyContent: "center" };
export const button = {
  primary: { ...pill, background: C.green, color: "#fff", border: "none" } as CSSProperties,
  dark: { ...pill, background: C.dark, color: "#fff", border: "none" } as CSSProperties,
  plain: { ...pill, background: "#fff", color: C.ink, border: `1.5px solid ${C.border}` } as CSSProperties,
  danger: { ...pill, background: "#fff", color: "#C4281F", border: "1.5px solid #F3B9B3" } as CSSProperties,
};
export const small: CSSProperties = { height: 34 };
export const off: CSSProperties = { opacity: 0.45 };

export const chip = (on: boolean): CSSProperties => ({
  height: 36, borderRadius: 18, fontWeight: 600, fontSize: 13, padding: "0 14px", display: "inline-flex", alignItems: "center",
  ...(on ? { background: C.dark, color: "#fff", border: "none" } : { background: "#fff", color: C.ink, border: `1px solid ${C.border}` }),
});

const TAGS = {
  grey: ["#ECEEF3", "#12142A"], green: ["#EAF4D9", "#3F7A0A"], amber: ["#FFF1D6", "#A35E00"], red: ["#FDECEA", "#C4281F"], blue: ["#E3EEFF", "#1F4FA8"], dark: ["#1C1F36", "#E6E8F2"],
} as const;
export type Tone = keyof typeof TAGS;
export const tagStyle = (tone: Tone): CSSProperties => ({ fontSize: 12, fontWeight: 600, background: TAGS[tone][0], color: TAGS[tone][1], borderRadius: 10, padding: "3px 10px", whiteSpace: "nowrap", border: "none" });
export const Tag = ({ tone = "grey", children }: { tone?: Tone; children: ReactNode }) => <span style={tagStyle(tone)}>{children}</span>;

export const card: CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 24, padding: 20, minWidth: 0 };
export const darkCard: CSSProperties = { background: C.dark, borderRadius: 24, padding: 20, color: "#fff", display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start", minWidth: 0 };
export const input: CSSProperties = { height: 46, borderRadius: 14, background: "#fff", border: `1px solid ${C.border}`, padding: "0 14px", fontSize: 14, color: C.ink, width: "100%", boxSizing: "border-box" };
export const fieldLabel: CSSProperties = { fontSize: 12, color: C.muted, fontWeight: 600, marginBottom: 6, display: "block" };
export const note: CSSProperties = { fontSize: 12, color: C.muted, marginTop: 12 };

export function Page({ title, sub, actions, gap = 20, children }: { title: string; sub: string; actions?: ReactNode; gap?: number; children: ReactNode }) {
  return (
    <main style={{ flex: "999 1 560px", minWidth: 0, padding: 32, display: "flex", flexDirection: "column", gap }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: "-0.4px" }}>{title}</h1>
          <div style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>{sub}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>
      </div>
      {children}
    </main>
  );
}

export function CardHead({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{title}</h2>
      {action}
    </div>
  );
}

export const Avatar = ({ name, size = 36 }: { name: string; size?: number }) => (
  <span style={{ width: size, height: size, borderRadius: size / 2, background: C.dark, color: C.lime, fontWeight: 800, fontSize: size > 40 && size < 50 ? 18 : size / 2, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
    {name.slice(0, 1).toUpperCase()}
  </span>
);

export const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, padding: "7px 0", borderBottom: `1px solid ${C.rule}` }}>
    <span style={{ color: C.muted }}>{label}</span>
    <b style={{ textAlign: "right" }}>{children}</b>
  </div>
);

export const ChipLink = ({ href, on, children }: { href: string; on: boolean; children: ReactNode }) => (
  <Link href={href} style={chip(on)} aria-current={on ? "true" : undefined}>{children}</Link>
);

/** A control the design shows that nothing behind it can do yet. */
export const Later = ({ style, children }: { style: CSSProperties; children: ReactNode }) => (
  <button type="button" disabled title="Not available yet" style={style}>{children}</button>
);

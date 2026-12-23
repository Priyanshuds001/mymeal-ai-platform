"use client";

import { useActionState } from "react";
import { button, C, fieldLabel, input } from "@/components/admin/ui";
import { checkCode, demoSignIn, sendLink, signInWithPassword, startSetup, type CodeState, type LinkState, type SetupState } from "./actions";

const wide = { ...button.primary, width: "100%", height: 46, borderRadius: 23 };
const Problem = ({ text }: { text?: string }) => (text ? <p role="alert" style={{ color: "#C4281F", fontSize: 13, fontWeight: 600, margin: "12px 0 0" }}>{text}</p> : null);

export function EmailForm() {
  const [state, action, pending] = useActionState<LinkState, FormData>(sendLink, {});
  if (state.message) return <p role="status" style={{ fontSize: 14, margin: 0 }}><b>Check your email.</b> {state.message}</p>;
  return (
    <form action={action}>
      <label htmlFor="email" style={fieldLabel}>Work email</label>
      <input id="email" name="email" type="email" autoComplete="username" required style={input} />
      <Problem text={state.error} />
      <button type="submit" disabled={pending} style={{ ...wide, marginTop: 14 }}>{pending ? "Sending…" : "Email me a sign-in link"}</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<CodeState, FormData>(signInWithPassword, {});
  return (
    <form action={action} style={{ marginBottom: 18, paddingBottom: 18, borderBottom: "1px solid #E5E7EB" }}>
      <label htmlFor="pw-email" style={fieldLabel}>Email</label>
      <input id="pw-email" name="email" type="email" autoComplete="username" required style={input} />
      <label htmlFor="password" style={{ ...fieldLabel, marginTop: 12 }}>Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required style={input} />
      <Problem text={state.error} />
      <button type="submit" disabled={pending} style={{ ...wide, marginTop: 14 }}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

export function CodeForm({ factorId }: { factorId: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(checkCode, {});
  return (
    <form action={action}>
      <input type="hidden" name="factorId" value={factorId} />
      <label htmlFor="code" style={fieldLabel}>6-digit code</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required style={{ ...input, fontSize: 20, letterSpacing: 4 }} />
      <Problem text={state.error} />
      <button type="submit" disabled={pending} style={{ ...wide, marginTop: 14 }}>{pending ? "Checking…" : "Sign in"}</button>
    </form>
  );
}

export function SetupForm() {
  const [state, action, pending] = useActionState<SetupState>(startSetup, {});
  if (!state.factorId) {
    return (
      <form action={action}>
        <p style={{ fontSize: 14, marginTop: 0 }}>Staff need an authenticator app, such as Google Authenticator, as a second step.</p>
        <Problem text={state.error} />
        <button type="submit" disabled={pending} style={wide}>{pending ? "Preparing…" : "Set up authenticator"}</button>
      </form>
    );
  }
  return (
    <div>
      <p style={{ fontSize: 14, marginTop: 0 }}>Scan this with your authenticator app, then enter the code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data: image made by the sign-in service */}
      <img src={state.qr} alt="QR code for your authenticator app" width={180} height={180} style={{ display: "block", margin: "0 auto 8px" }} />
      <p style={{ fontSize: 12, color: C.muted, wordBreak: "break-all", textAlign: "center" }}>Cannot scan? Type this key: <b>{state.secret}</b></p>
      <CodeForm factorId={state.factorId} />
    </div>
  );
}

/** Shown only on this computer in a development run; the live site never renders it. */
export function DemoForm() {
  const [state, action, pending] = useActionState<CodeState>(demoSignIn, {});
  return (
    <form action={action} style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid #E5E7EB" }}>
      <p style={{ fontSize: 12, color: C.muted, margin: "0 0 8px" }}>Development sign-in (this computer only)</p>
      <button type="submit" disabled={pending} style={wide}>{pending ? "Signing in…" : "Demo sign-in"}</button>
      <Problem text={state.error} />
    </form>
  );
}

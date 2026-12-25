"use client";

import { startTransition, useActionState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { button, input } from "./ui";

export interface ActionState {
  error?: string;
  /** Clashes the admin may save past by giving a reason (AC-ADM-14). */
  warnings?: string[];
  /** The cook the warnings are about. A reason counts for that cook only. */
  warnedFor?: string;
  done?: string;
  /** A new PIN, shown to the admin once. */
  pin?: string;
  cookId?: string;
}
export type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** "Save anyway" with no reason said nothing, so it looked broken. Only this button asks: the form's own button may be pressed again without one. */
const askWhy = (e: MouseEvent<HTMLButtonElement>) => {
  const reason = e.currentTarget.form?.elements.namedItem("reason");
  if (!(reason instanceof HTMLInputElement) || reason.value.trim()) return;
  e.preventDefault();
  reason.setCustomValidity("Write a reason to save anyway.");
  reason.reportValidity();
  reason.setCustomValidity("");
};

/** A form that shows what the server answered: a refusal, warnings with a place for the reason, or what was saved. */
export function ActionForm({ id, action, fields, style, children }: { id?: string; action: Action; fields?: Record<string, string>; style?: CSSProperties; children: ReactNode }) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  // React empties a form after its action, refused or not; sending the data ourselves keeps what was typed
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => run(data));
  };
  return (
    <form id={id} action={run} onSubmit={send} style={style} aria-busy={pending}>
      {Object.entries(fields ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      {state.warnings?.length ? (
        <div style={{ background: "#FFF1D6", color: "#A35E00", borderRadius: 14, padding: "10px 14px", fontSize: 13, marginTop: 12 }}>
          {state.warnings.map((w) => <div key={w}>{w}</div>)}
          <input key={state.warnedFor} name="reason" aria-label="Reason to continue" placeholder="Reason to continue (needed)" style={{ ...input, marginTop: 8 }} />
          <button type="submit" disabled={pending} onClick={askWhy} style={{ ...button.dark, marginTop: 8 }}>Save anyway</button>
        </div>
      ) : null}
      {state.error && !state.warnings?.length ? <div role="alert" style={{ background: "#FDECEA", color: "#C4281F", borderRadius: 14, padding: "10px 14px", fontSize: 13, marginTop: 8 }}>{state.error}</div> : null}
      {state.done ? <div role="status" style={{ background: "#EAF4D9", color: "#3F7A0A", borderRadius: 14, padding: "10px 14px", fontSize: 13, marginTop: 8 }}>{state.done}{state.pin ? <b style={{ letterSpacing: 4, marginLeft: 8 }}>{state.pin}</b> : null}</div> : null}
    </form>
  );
}

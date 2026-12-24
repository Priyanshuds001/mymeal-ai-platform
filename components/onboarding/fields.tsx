import type { ReactNode } from "react";
import { first, has, type Values } from "@/lib/onboarding/values";

/** Small form pieces shared by every screen. Each field has a real label, and each refusal sits under its field with role=alert. */

type Errors = Record<string, string>;
export interface FieldProps {
  values?: Values;
  errors?: Errors;
}

const INPUT = "mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-3 text-base text-neutral-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600";
const HINT = "mt-1 text-sm text-neutral-600";

export function ErrorText({ name, errors }: { name: string; errors?: Errors }) {
  const message = errors?.[name];
  if (!message) return null;
  return (
    <p id={`${name}-error`} role="alert" className="mt-1 text-sm font-medium text-red-700">
      {message}
    </p>
  );
}

const describedBy = (name: string, errors: Errors | undefined, hint: boolean) =>
  [errors?.[name] ? `${name}-error` : "", hint ? `${name}-hint` : ""].filter(Boolean).join(" ") || undefined;

export function TextField({ name, label, hint, unit, type = "text", inputMode, placeholder, values, errors, optional }: FieldProps & {
  name: string;
  label: string;
  hint?: string;
  unit?: string;
  type?: "text" | "number" | "date";
  inputMode?: "decimal" | "numeric" | "text";
  placeholder?: string;
  optional?: boolean;
}) {
  return (
    <div className="mt-4">
      <label htmlFor={name} className="block text-sm font-semibold text-neutral-900">
        {label}
        {optional ? <span className="font-normal text-neutral-600"> (optional)</span> : null}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={name}
          name={name}
          type={type}
          inputMode={inputMode}
          step={type === "number" ? "any" : undefined}
          placeholder={placeholder}
          defaultValue={first(values, name)}
          aria-invalid={errors?.[name] ? true : undefined}
          aria-describedby={describedBy(name, errors, !!hint)}
          className={INPUT}
        />
        {unit ? <span className="mt-1 text-sm text-neutral-600">{unit}</span> : null}
      </div>
      {hint ? <p id={`${name}-hint`} className={HINT}>{hint}</p> : null}
      <ErrorText name={name} errors={errors} />
    </div>
  );
}

export function TextArea({ name, label, hint, values, errors, optional }: FieldProps & { name: string; label: string; hint?: string; optional?: boolean }) {
  return (
    <div className="mt-4">
      <label htmlFor={name} className="block text-sm font-semibold text-neutral-900">
        {label}
        {optional ? <span className="font-normal text-neutral-600"> (optional)</span> : null}
      </label>
      <textarea
        id={name}
        name={name}
        rows={2}
        defaultValue={first(values, name)}
        aria-invalid={errors?.[name] ? true : undefined}
        aria-describedby={describedBy(name, errors, !!hint)}
        className={INPUT}
      />
      {hint ? <p id={`${name}-hint`} className={HINT}>{hint}</p> : null}
      <ErrorText name={name} errors={errors} />
    </div>
  );
}

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

/** A group of radios (one answer) or checkboxes (any number), with the question as its legend. */
export function ChoiceGroup({ name, legend, hint, options, kind, values, errors, optional }: FieldProps & {
  name: string;
  legend: string;
  hint?: string;
  options: Option[];
  kind: "radio" | "checkbox";
  optional?: boolean;
}) {
  return (
    <fieldset className="mt-5" aria-describedby={describedBy(name, errors, !!hint)} aria-invalid={errors?.[name] ? true : undefined}>
      <legend className="text-sm font-semibold text-neutral-900">
        {legend}
        {optional ? <span className="font-normal text-neutral-600"> (optional)</span> : null}
      </legend>
      {hint ? <p id={`${name}-hint`} className={HINT}>{hint}</p> : null}
      <div className="mt-2 grid gap-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-neutral-300 bg-white px-3 py-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
            <input type={kind} name={name} value={o.value} defaultChecked={has(values, name, o.value)} className="mt-1 h-5 w-5 accent-emerald-700" />
            <span>
              <span className="block text-base text-neutral-900">{o.label}</span>
              {o.hint ? <span className="block text-sm text-neutral-600">{o.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
      <ErrorText name={name} errors={errors} />
    </fieldset>
  );
}

/** One checkbox with its own label, for yes/no answers. */
export function CheckBox({ name, label, hint, values, errors }: FieldProps & { name: string; label: string; hint?: string }) {
  return (
    <div className="mt-5">
      <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-neutral-300 bg-white px-3 py-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
        <input
          type="checkbox"
          name={name}
          defaultChecked={first(values, name) !== ""}
          aria-invalid={errors?.[name] ? true : undefined}
          aria-describedby={describedBy(name, errors, !!hint)}
          className="mt-1 h-5 w-5 accent-emerald-700"
        />
        <span>
          <span className="block text-base text-neutral-900">{label}</span>
          {hint ? <span id={`${name}-hint`} className="block text-sm text-neutral-600">{hint}</span> : null}
        </span>
      </label>
      <ErrorText name={name} errors={errors} />
    </div>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mt-8 text-lg font-semibold text-neutral-900">{children}</h2>;
}

export const buttonClass = "inline-flex min-h-12 items-center justify-center rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-400";
export const linkButtonClass = "inline-flex min-h-12 items-center justify-center rounded-lg border border-neutral-300 bg-white px-5 py-3 text-base font-semibold text-neutral-900 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-2";

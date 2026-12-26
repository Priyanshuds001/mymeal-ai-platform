import { Fragment } from "react";
import { Pressable, View } from "react-native";
import { shownFields, togglePick, type ChoiceField, type Field, type TextFieldSpec } from "@core/onboarding/form-spec";
import type { Values } from "@core/onboarding/values";
import { ageFromDate, BirthDateSelect } from "./birth-date";
import { Chip, NumberCard } from "./components";
import { HeightSelect } from "./height-select";
import { colors, ui } from "./theme";
import { Text, TextInput } from "./ui";

/**
 * Draws the fields of a step from the shared form spec in the design file's look (spec 012, AC-NAT-10): caps section labels, round chips
 * for short choices, option cards with a green tick for choices that have a hint, figure cards for numbers and pill text boxes.
 * Every control keeps its role, checked state and label for screen readers, and refusals sit under the field with the alert role.
 */
type Props = { field: Field; values: Values; errors: Record<string, string>; onChange: (name: string, value: string[]) => void; activityCards?: boolean };

function Error({ text }: { text?: string }) {
  return text ? <Text accessibilityRole="alert" style={{ color: colors.errorText, fontSize: 12, fontWeight: "700", marginTop: 6 }}>{text}</Text> : null;
}

function Tick({ on }: { on: boolean }) {
  return on ? (
    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>✓</Text>
    </View>
  ) : (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderStrong }} />
  );
}

/** A choice with a hint, drawn as the design's option card: lime tint and border when picked. */
function OptionCard({ label, hint, on, role, onPress }: { label: string; hint?: string; on: boolean; role: "radio" | "checkbox"; onPress: () => void }) {
  return (
    <Pressable accessibilityRole={role} aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={hint ? `${label}. ${hint}` : label} onPress={onPress}
      style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14, marginTop: 8, borderWidth: 1.5, borderColor: on ? colors.lime : colors.border, backgroundColor: on ? colors.limeTint : colors.card }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 12, color: colors.muted }}>{hint}</Text> : null}
      </View>
      <Tick on={on} />
    </Pressable>
  );
}

function Caps({ text, optional }: { text: string; optional?: boolean }) {
  return (
    <Text accessibilityRole="header" style={ui.caps}>
      {text}
      {optional ? " (optional)" : ""}
    </Text>
  );
}

function Choices({ field, values, errors, onChange, activityCards }: Props & { field: ChoiceField }) {
  const picked = values[field.name] ?? [];
  const radio = field.kind === "radio";
  const cards = field.options.some((o) => o.hint) && (field.name !== "activity" || activityCards === true);
  const toggle = (value: string) => onChange(field.name, radio ? [value] : togglePick(picked, value));
  return (
    <View style={{ marginTop: 18 }} accessibilityRole={radio ? "radiogroup" : undefined}>
      <Caps text={field.legend} optional={field.optional} />
      {field.hint ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: -4, marginBottom: 8 }}>{field.hint}</Text> : null}
      {cards ? (
        field.options.map((o) => <OptionCard key={o.value} label={o.label} hint={o.hint} on={picked.includes(o.value)} role={radio ? "radio" : "checkbox"} onPress={() => toggle(o.value)} />)
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {field.options.map((o) => (
            <Chip key={o.value} label={o.label} on={picked.includes(o.value)} accessibilityLabel={o.hint ? `${o.label}. ${o.hint}` : o.label} onPress={() => toggle(o.value)} />
          ))}
        </View>
      )}
      <Error text={errors[field.name]} />
    </View>
  );
}

function TextBox({ field, values, errors, onChange }: Props & { field: TextFieldSpec }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted, marginBottom: 6 }}>
        {field.label}
        {field.optional ? " (optional)" : ""}
      </Text>
      <TextInput
        accessibilityLabel={field.label}
        value={values[field.name]?.[0] ?? ""}
        onChangeText={(t) => onChange(field.name, [t])}
        multiline={field.kind === "textarea"}
        autoCapitalize="none"
        style={[ui.input, field.kind === "textarea" && { height: 84, paddingTop: 14, textAlignVertical: "top" }, errors[field.name] ? { borderColor: colors.errorText } : null]}
      />
      {field.hint ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>{field.hint}</Text> : null}
      <Error text={errors[field.name]} />
    </View>
  );
}

export function FieldView(props: Props) {
  const { field, values, errors, onChange } = props;
  if (field.kind === "radio" || field.kind === "checkbox") return <Choices {...props} field={field} />;
  if (field.kind === "check") {
    const on = (values[field.name]?.[0] ?? "") !== "";
    return (
      <View style={{ marginTop: 14 }}>
        <OptionCard label={field.label} hint={field.hint} on={on} role="checkbox" onPress={() => onChange(field.name, on ? [] : ["on"])} />
        <Error text={errors[field.name]} />
      </View>
    );
  }
  if (field.name === "birthDate") {
    return (
      <View style={{ marginTop: 14 }}>
        <BirthDateSelect value={values.birthDate?.[0] ?? ""} onPick={(typed) => onChange("birthDate", [typed])} />
        {field.hint ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>{field.hint}</Text> : null}
        <Error text={errors.birthDate} />
      </View>
    );
  }
  return <TextBox {...props} field={field as TextFieldSpec} />;
}

/** All the fields of a form. Numbers that sit together are drawn as the design's two-column figure cards ("Age 8 years", "Height 128 cm"). */
export function FieldList({ fields: every, values, errors, onChange, activityCards }: { fields: Field[]; values: Values; errors: Record<string, string>; onChange: (name: string, value: string[]) => void; activityCards?: boolean }) {
  const fields = shownFields(every, values);
  const born = ageFromDate(values.birthDate?.[0] ?? "");
  const out: React.ReactNode[] = [];
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.kind !== "number") {
      out.push(<FieldView key={f.name} field={f} values={values} errors={errors} onChange={onChange} activityCards={activityCards} />);
      continue;
    }
    const run: TextFieldSpec[] = [];
    while (i < fields.length && fields[i].kind === "number") run.push(fields[i++] as TextFieldSpec);
    i--;
    out.push(
      <View key={run[0].name} style={{ marginTop: 14 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 }}>
          {run.map((n) => n.name === "heightCm" ? (
            <HeightSelect key={n.name} value={values.heightCm?.[0] ?? ""} age={values.ageYears?.[0]} birthDate={values.birthDate?.[0]} onPick={(cm) => onChange("heightCm", [cm])} />
          ) : n.name === "ageYears" && born ? <Fragment key={n.name}>{born}</Fragment> : (
            <NumberCard key={n.name} label={n.label} unit={n.unit ?? ""} optional={n.optional} value={values[n.name]?.[0] ?? ""} onChangeText={(t) => onChange(n.name, [t])} />
          ))}
        </View>
        {run.map((n) => (errors[n.name] ? <Error key={n.name} text={`${n.label}: ${errors[n.name]}`} /> : null))}
      </View>,
    );
  }
  return <>{out}</>;
}

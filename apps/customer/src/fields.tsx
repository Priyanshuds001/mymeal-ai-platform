import { Pressable, Text, TextInput, View } from "react-native";
import type { ChoiceField, Field, TextFieldSpec } from "@core/onboarding/form-spec";
import type { Values } from "@core/onboarding/values";
import { colors, ui } from "./theme";

/**
 * Draws the fields of a step from the shared form spec (spec 012, AC-NAT-10). Each field has a visible label, a role for screen readers,
 * a checked state, and its refusal sits under it with the alert role. Rows are at least 48 points tall.
 */
type Props = { field: Field; values: Values; errors: Record<string, string>; onChange: (name: string, value: string[]) => void };

const ROW = { minHeight: 48, flexDirection: "row", alignItems: "flex-start", gap: 12, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginTop: 8, backgroundColor: "#fff" } as const;

function Mark({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <View style={{ width: 22, height: 22, marginTop: 1, borderWidth: 2, borderColor: on ? colors.brand : "#737373", borderRadius: round ? 11 : 4, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.brand : "#fff" }}>
      {on ? <View style={{ width: round ? 8 : 10, height: round ? 8 : 10, borderRadius: round ? 4 : 2, backgroundColor: "#fff" }} /> : null}
    </View>
  );
}

function Error({ text }: { text?: string }) {
  return text ? <Text accessibilityRole="alert" style={{ color: "#b91c1c", fontSize: 14, fontWeight: "600", marginTop: 6 }}>{text}</Text> : null;
}

function Choices({ field, values, errors, onChange }: Props & { field: ChoiceField }) {
  const picked = values[field.name] ?? [];
  const radio = field.kind === "radio";
  return (
    <View style={{ marginTop: 20 }} accessibilityRole="radiogroup">
      <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
        {field.legend}
        {field.optional ? <Text style={{ fontWeight: "400", color: colors.muted }}> (optional)</Text> : null}
      </Text>
      {field.hint ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 4 }}>{field.hint}</Text> : null}
      {field.options.map((o) => {
        const on = picked.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole={radio ? "radio" : "checkbox"}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.hint ? `${o.label}. ${o.hint}` : o.label}
            onPress={() => onChange(field.name, radio ? [o.value] : on ? picked.filter((x) => x !== o.value) : [...picked, o.value])}
            style={[ROW, { borderColor: on ? colors.brand : colors.border, backgroundColor: on ? "#ecfdf5" : "#fff" }]}
          >
            <Mark on={on} round={radio} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: colors.text }}>{o.label}</Text>
              {o.hint ? <Text style={{ fontSize: 14, color: colors.muted }}>{o.hint}</Text> : null}
            </View>
          </Pressable>
        );
      })}
      <Error text={errors[field.name]} />
    </View>
  );
}

function Text_({ field, values, errors, onChange }: Props & { field: TextFieldSpec }) {
  const numeric = field.kind === "number";
  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
        {field.label}
        {field.optional ? <Text style={{ fontWeight: "400", color: colors.muted }}> (optional)</Text> : null}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <TextInput
          accessibilityLabel={field.label}
          value={values[field.name]?.[0] ?? ""}
          onChangeText={(t) => onChange(field.name, [t])}
          keyboardType={numeric ? "decimal-pad" : "default"}
          multiline={field.kind === "textarea"}
          autoCapitalize="none"
          style={[ui.input, { flex: 1 }, field.kind === "textarea" && { minHeight: 72, textAlignVertical: "top" }, errors[field.name] ? { borderColor: "#b91c1c" } : null]}
        />
        {field.unit ? <Text style={{ fontSize: 14, color: colors.muted }}>{field.unit}</Text> : null}
      </View>
      {field.hint ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 4 }}>{field.hint}</Text> : null}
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
      <View style={{ marginTop: 20 }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on }}
          accessibilityLabel={field.hint ? `${field.label}. ${field.hint}` : field.label}
          onPress={() => onChange(field.name, on ? [] : ["on"])}
          style={[ROW, { borderColor: on ? colors.brand : colors.border, backgroundColor: on ? "#ecfdf5" : "#fff", marginTop: 0 }]}
        >
          <Mark on={on} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, color: colors.text }}>{field.label}</Text>
            {field.hint ? <Text style={{ fontSize: 14, color: colors.muted }}>{field.hint}</Text> : null}
          </View>
        </Pressable>
        <Error text={errors[field.name]} />
      </View>
    );
  }
  return <Text_ {...props} field={field as TextFieldSpec} />;
}

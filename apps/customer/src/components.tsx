import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Link } from "expo-router";
import { colors, ui } from "./theme";
import { Text, TextInput } from "./ui";

/** Every control here is copied from the design file (390 px boards): sizes, radii, colours and weights are the file's own. */

/** Top row: round back button, an optional step bar ("Step 1 of 2"), then the title. `back` says where the arrow goes; the default is Home. */
export function Screen({ title, subtitle, back, progress, children }: { title: string; subtitle?: string; back?: { href: string; label: string }; progress?: { step: number; of: number }; children: ReactNode }) {
  const b = back ?? { href: "/", label: "Home" };
  return (
    <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48, flexGrow: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 48 }}>
        <Link href={b.href as never} asChild>
          <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${b.label}`} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 20, color: colors.text, fontWeight: "600" }}>‹</Text>
          </Pressable>
        </Link>
        {progress ? (
          <>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: progress.of, now: progress.step }} style={{ flex: 1, flexDirection: "row", gap: 6 }}>
              {Array.from({ length: progress.of }, (_, i) => (
                <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < progress.step ? colors.lime : colors.track }} />
              ))}
            </View>
            <Text accessibilityLabel={`Step ${progress.step} of ${progress.of}`} style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>Step {progress.step} of {progress.of}</Text>
          </>
        ) : null}
      </View>
      <View style={{ marginTop: 10 }}>
        <Text accessibilityRole="header" style={ui.title}>{title}</Text>
        {subtitle ? <Text style={ui.body}>{subtitle}</Text> : null}
      </View>
      {children}
    </ScrollView>
  );
}

/** The design's buttons are pills 52 high: dark (#0E1020) for the main action, white with a grey outline for the others. */
export function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[ui.button, secondary && { backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong }, disabled && { opacity: 0.45 }]}>
      <Text style={[ui.buttonText, secondary && { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A small pill (design: 40 high, 13 px bold). Dark when picked, white with a grey outline when not. */
export function Chip({ label, on, onPress, accessibilityLabel, disabled }: { label: string; on?: boolean; onPress?: () => void; accessibilityLabel?: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected: !!on, disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={{ height: 40, borderRadius: 20, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.ink : colors.card, borderWidth: 1.5, borderColor: on ? colors.ink : colors.borderStrong, opacity: disabled ? 0.45 : 1 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "#fff" : colors.text }}>{label}</Text>
    </Pressable>
  );
}

export function Notice({ kind, text }: { kind: "notice" | "error"; text: string }) {
  return (
    <View accessibilityRole="alert" style={[ui.error, kind === "notice" && { backgroundColor: colors.limeTint }]}>
      <Text style={[ui.errorText, kind === "notice" && { color: colors.limeDark }]}>{text}</Text>
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" color={colors.lime} style={{ marginTop: 32 }} />;
}

/** White card: radius 20, 1 px #E4E6EE border (the design's card). */
export const card = { backgroundColor: colors.card, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: colors.border, marginTop: 10 } as const;

/** The design's small figure card ("Age 8 years"): 11 px label over a 22 px value with a unit. */
export function NumberCard({ label, value, unit, onChangeText, optional }: { label: string; value: string; unit: string; onChangeText: (t: string) => void; optional?: boolean }) {
  return (
    <View style={{ width: "48.5%", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>{label}{optional ? " (optional)" : ""}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
        <NumberInput label={label} value={value} onChangeText={onChangeText} />
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.muted }}>{unit}</Text>
      </View>
    </View>
  );
}

function NumberInput({ label, value, onChangeText }: { label: string; value: string; onChangeText: (t: string) => void }) {
  return <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder="–" placeholderTextColor={colors.muted} keyboardType="decimal-pad" style={{ minWidth: 40, padding: 0, marginTop: 2, fontSize: 22, fontWeight: "800", color: colors.text }} />;
}

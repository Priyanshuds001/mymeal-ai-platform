import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { BackButton } from "./components";
import { Text } from "./ui";
import { colors } from "./theme";
import { title } from "@core/cook/visit";
import { useVisit } from "./visit-state";

/** Pieces shared by the meal log boards, 72 to 78. */

export function LogHeader({ step }: { step: 1 | 2 | 3 | 4 }) {
  const [{ visit }] = useVisit();
  return (
    <View style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <BackButton />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "800", color: colors.text }}>{visit ? `${visit.householdName} · ${title(visit.slot)}` : ""}</Text>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>{step} / 4</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
        {[1, 2, 3, 4].map((i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? colors.lime : colors.track }} />)}
      </View>
    </View>
  );
}

export function Heading({ small, title, note }: { small?: string; title: string; note?: string }) {
  return (
    <View style={{ marginBottom: 6 }}>
      {small ? <Text style={{ fontSize: 11, fontWeight: "800", color: "#3F7A0A", textTransform: "uppercase" }}>{small}</Text> : null}
      <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: "800", color: colors.text, letterSpacing: -0.4 }}>{title}</Text>
      {note ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>{note}</Text> : null}
    </View>
  );
}

export function Amount({ value, label, onChange }: { value: string; label: string; onChange: (by: 1 | -1) => void }) {
  const button = (by: 1 | -1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${by > 0 ? "More" : "Less"} ${label}`} onPress={() => onChange(by)}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: by > 0 ? colors.limeDark : colors.card, borderWidth: by > 0 ? 0 : 1, borderColor: colors.borderStrong }}>
      <Text style={{ fontSize: 20, fontWeight: "800", color: by > 0 ? "#fff" : colors.text }}>{by > 0 ? "+" : "−"}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {button(-1)}
      <Text style={{ minWidth: 28, textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.text }}>{value}</Text>
      {button(1)}
    </View>
  );
}

export function Box({ on, children }: { on?: boolean; children: ReactNode }) {
  return <View style={{ backgroundColor: on ? colors.limeTint : colors.card, borderWidth: on ? 2 : 1, borderColor: on ? colors.lime : colors.border, borderRadius: 20, padding: 14, marginTop: 10 }}>{children}</View>;
}

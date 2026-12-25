import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Icon, type IconName } from "./icons";
import { Round } from "./visit-ui";
import { Text } from "./ui";
import { colors } from "./theme";

/** Pieces shared by the jobs, pay and account boards, 49 to 59 and 69. */

export const EXAMPLE = "Example only. Nothing here is your real data and nothing is saved.";

/** The header of the tabbed boards: profile, a small line over the title, and one action. */
export function TabHeader({ small, title, icon, label, onPress, tone = "white" }: { small: string; title: string; icon: IconName; label: string; onPress: () => void; tone?: "white" | "yellow" }) {
  const router = useRouter();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
      <Round icon="user" tone="grey" label="Profile" onPress={() => router.push("/profile")} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, color: colors.muted }}>{small}</Text>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>{title}</Text>
      </View>
      <Round icon={icon} tone={tone} label={label} onPress={onPress} />
    </View>
  );
}

export function Segments({ items, value, onChange }: { items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: "#E4E6EE", borderRadius: 22, padding: 4 }}>
      {items.map((i) => (
        <Pressable key={i} accessibilityRole="tab" aria-selected={value === i} accessibilityState={{ selected: value === i }} onPress={() => onChange(i)}
          style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: value === i ? colors.card : "transparent" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: value === i ? colors.text : colors.muted }}>{i}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const Facts = ({ rows }: { rows: [string, string][] }) => (
  <>
    {rows.map(([name, value]) => (
      <View key={name} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <Text style={{ fontSize: 13, color: colors.muted }}>{name}</Text>
        <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>{value}</Text>
      </View>
    ))}
  </>
);

export const Tags = ({ items }: { items: string[] }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
    {items.map((i) => <Text key={i} style={{ fontSize: 11, fontWeight: "700", color: colors.text, backgroundColor: colors.track, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>{i}</Text>)}
  </View>
);

export const Small = ({ children }: { children: ReactNode }) => (
  <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginBottom: 6 }}>{children}</Text>
);

/** A row in a list card: icon, title, note, and something at the end. */
export function Row({ icon, tint = "transparent", title, note, end, onPress }: { icon?: IconName; tint?: string; title: string; note?: string; end?: ReactNode; onPress?: () => void }) {
  const style = { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 6 } as const;
  const inside = (
    <>
      {icon ? <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={17} /></View> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{title}</Text>
        {note ? <Text style={{ fontSize: 12, color: colors.muted }}>{note}</Text> : null}
      </View>
      {end ?? (onPress ? <Text style={{ fontSize: 18, color: colors.muted }}>›</Text> : null)}
    </>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={style}>{inside}</Pressable> : <View style={style}>{inside}</View>;
}

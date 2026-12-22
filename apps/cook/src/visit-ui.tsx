import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Circle } from "react-native-svg";
import { BackButton, Card } from "./components";
import { Icon, type IconName } from "./icons";
import { Text } from "./ui";
import { colors } from "./theme";

/** Pieces shared by the daily work boards, 41 to 48. */

export const EXAMPLE = "Example only. These are not your visits and nothing here is saved.";

export function Header({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
      <BackButton />
      <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", fontSize: 16, fontWeight: "800", color: colors.text }}>{title}</Text>
      <View style={{ width: 44, height: 44 }}>{right}</View>
    </View>
  );
}

export function Round({ icon, label, onPress, tone = "white" }: { icon: IconName; label: string; onPress: () => void; tone?: "white" | "yellow" | "grey" }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: tone === "yellow" ? "#FFC21A" : tone === "grey" ? "#E1E3EC" : colors.card, borderWidth: tone === "white" ? 1 : 0, borderColor: colors.border }}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

export function Dark({ children }: { children: ReactNode }) {
  return <View style={{ backgroundColor: colors.ink, borderRadius: 26, padding: 16 }}>{children}</View>;
}

export function Pill({ text, tone }: { text: string; tone: "green" | "amber" | "dark" | "grey" | "red" }) {
  const [bg, fg] = { green: [colors.limeTint, "#3F7A0A"], amber: ["#FFF0CF", "#8A5A00"], dark: ["#262A40", "#fff"], grey: [colors.track, colors.text], red: ["#FDE8E8", "#C4281F"] }[tone];
  return <View style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: fg }}>{text}</Text></View>;
}

export function Plate({ size = 48 }: { size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Circle cx="24" cy="24" r="22" fill="#fff" stroke={colors.border} strokeWidth="1.5" />
        <Circle cx="20" cy="27" r="11" fill="#F0A24A" />
        <Circle cx="30" cy="17" r="8" fill="#E8C98E" />
        <Circle cx="31" cy="31" r="5" fill="#5FA21A" />
      </Svg>
    </View>
  );
}

export function Tick({ on, label, note, warning, right, strike, onPress }: { on: boolean; label: string; note?: string; warning?: boolean; right?: string; strike?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={right ? `${label}, ${right}` : label} onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 4 }}>
      <View style={{ width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.limeDark : colors.card, borderWidth: on ? 0 : 2, borderColor: colors.borderStrong }}>
        {on ? <Icon name="check" size={14} color="#fff" stroke={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: on && right ? "400" : "700", color: on && right ? colors.muted : colors.text, textDecorationLine: on && strike ? "line-through" : "none" }}>{label}</Text>
        {note ? <Text style={{ fontSize: 12, color: warning ? "#C4281F" : colors.muted }}>{note}</Text> : null}
      </View>
      {right ? <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{right}</Text> : null}
    </Pressable>
  );
}

export function Warning({ tone, bold, text }: { tone: "red" | "amber" | "green"; bold: string; text: string }) {
  const [bg, border, fg] = { red: ["#FDECEA", "#F5C2BE", "#8E1C14"], amber: ["#FFF1CF", "#F3D58A", "#6B4700"], green: [colors.limeTint, "#CFE6B0", "#2F5C07"] }[tone];
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: bg, borderColor: border, borderWidth: 1, borderRadius: 18, padding: 12, marginTop: 10 }}>
      <Icon name={tone === "green" ? "check" : "alert"} size={18} color={fg} />
      <Text style={{ flex: 1, fontSize: 12, color: fg }}><Text style={{ fontWeight: "800", color: fg }}>{bold} </Text>{text}</Text>
    </View>
  );
}

/** A card that opens another screen: title, a note and a small pill. */
export function LinkCard({ title, note, pill, tone = "amber", onPress }: { title: string; note: string; pill: string; tone?: "amber" | "green"; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${pill}`} onPress={onPress}>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{title}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{note}</Text>
          </View>
          <Pill text={pill} tone={tone} />
          <Text style={{ fontSize: 18, color: colors.muted }}>›</Text>
        </View>
      </Card>
    </Pressable>
  );
}

const TABS = [["home", "Today", "/today"], ["bag", "Jobs", "/jobs"], ["calendar", "Schedule", "/schedule"], ["card", "Earnings", "/earnings"], ["user", "Profile", "/profile"]] as const;

export function TabBar({ active }: { active: (typeof TABS)[number][1] }) {
  const router = useRouter();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-around", backgroundColor: colors.card, borderRadius: 32, borderWidth: 1, borderColor: colors.border, height: 68, alignItems: "center" }}>
      {TABS.map(([icon, name, path]) => {
        const on = name === active;
        return (
          <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={() => (name === "Profile" ? router.push(path) : router.replace(path))}
            style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", gap: 3 }}>
            <Icon name={icon} size={22} color={on ? colors.ink : "#8A90A6"} />
            {name === "Jobs" && !on ? <View style={{ position: "absolute", top: 8, right: 9, width: 7, height: 7, borderRadius: 4, backgroundColor: "#E5392F" }} /> : null}
            {on ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.ink }} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

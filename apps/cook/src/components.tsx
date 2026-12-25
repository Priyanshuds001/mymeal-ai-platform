import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "./icons";
import { Text, TextInput } from "./ui";
import { colors } from "./theme";

/** Sizes below are measured from the Cook App boards in the design file. */

/** A scrolling page with an optional button pinned to the bottom. */
export function Page({ children, footer, offline }: { children: ReactNode; footer?: ReactNode; offline?: boolean }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
      {offline ? (
        // the strip from the design's offline board
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: "#1C1F36", padding: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: "#fff", textAlign: "center" }}>No internet. Your logs are safe on this phone.</Text>
        </View>
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>{children}</ScrollView>
      {footer ? <View style={{ paddingHorizontal: 20, paddingVertical: 16 }}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function BackButton() {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/sign-in"))}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}>
      <Icon name="back" size={20} />
    </Pressable>
  );
}

export function StepBar({ step, of }: { step: number; of: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <BackButton />
      <View style={{ flex: 1, flexDirection: "row", gap: 6, marginLeft: 6, marginRight: 6 }}>
        {Array.from({ length: of }, (_, i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < step ? colors.lime : colors.track }} />)}
      </View>
      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>Step {step} of {of}</Text>
    </View>
  );
}

export function Title({ title, note }: { title: string; note: string }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "800", color: colors.text, letterSpacing: -0.6 }}>{title}</Text>
      <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>{note}</Text>
    </View>
  );
}

export const Label = ({ children }: { children: string }) => (
  <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted, marginTop: 10, marginBottom: 6 }}>{children}</Text>
);
export const Caps = ({ children }: { children: string }) => (
  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, textTransform: "uppercase", marginTop: 10, marginBottom: 10 }}>{children}</Text>
);

export function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <>
      <Label>{label}</Label>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#686D84" maxLength={80}
        style={{ height: 54, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, fontSize: 15, color: colors.text, backgroundColor: colors.card }} />
    </>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: "center", backgroundColor: on ? colors.ink : colors.card, borderWidth: 1, borderColor: on ? colors.ink : colors.borderStrong }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "#fff" : colors.text }}>{label}</Text>
    </Pressable>
  );
}

export const Chips = ({ items, chosen, onPress }: { items: string[]; chosen: string[]; onPress: (v: string) => void }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
    {items.map((i) => <Chip key={i} label={i} on={chosen.includes(i)} onPress={() => onPress(i)} />)}
  </View>
);

/** `accent` marks whose home a card is about. */
export function Card({ children, accent }: { children: ReactNode; accent?: string }) {
  return <View style={{ backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 10, ...(accent ? { borderLeftWidth: 6, borderLeftColor: accent } : null) }}>{children}</View>;
}

export function Stepper({ title, note, value, min, max, onChange }: { title: string; note: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const button = (sign: string, by: number, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onChange(Math.min(max, Math.max(min, value + by)))}
      style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.text }}>{sign}</Text>
    </Pressable>
  );
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{title}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{note}</Text>
        </View>
        {button("−", -1, `Less ${title}`)}
        <Text style={{ fontSize: 20, fontWeight: "800", color: colors.text, minWidth: 26, textAlign: "center" }}>{value}</Text>
        {button("+", 1, `More ${title}`)}
      </View>
    </Card>
  );
}

export function Button({ label, onPress, tone = "dark", disabled = false }: { label: string; onPress: () => void; tone?: "dark" | "green" | "white"; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={{ opacity: disabled ? 0.45 : 1, minHeight: 52, borderRadius: 26, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", backgroundColor: tone === "dark" ? colors.ink : tone === "green" ? colors.limeDark : colors.card, borderWidth: tone === "white" ? 1 : 0, borderColor: colors.borderStrong }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: tone === "white" ? colors.text : "#fff" }}>{label}</Text>
    </Pressable>
  );
}

/** A plain message under a form: what is missing, or what this preview cannot do yet. */
export const Message = ({ text }: { text: string | null }) =>
  text ? (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: "#FFF4DC", borderRadius: 16, padding: 12, marginBottom: 10 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#7A5200" }}>{text}</Text>
    </View>
  ) : null;

export const Wordmark = ({ size = 18 }: { size?: number }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
    <View style={{ width: size * 2, height: size * 2, borderRadius: size * 0.65, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
      <Icon name="sparkle" size={size} color="#fff" fill="#fff" />
    </View>
    <Text style={{ fontSize: size, fontWeight: "800", color: colors.text }}>MyMeal AI</Text>
    <View style={{ backgroundColor: colors.limeTint, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, fontWeight: "700", color: "#3F7A0A" }}>for cooks</Text>
    </View>
  </View>
);

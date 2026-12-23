import { useRef, type ComponentRef, type ReactNode, type Ref } from "react";
import { ActivityIndicator, Pressable, ScrollView, View, type TextInput as RNTextInput } from "react-native";
import { Link } from "expo-router";
import { useBack } from "./nav";
import { Icon } from "./icons";
import { AvatarIcon } from "./avatar";
import { colors, ui } from "./theme";
import { Text, TextInput } from "./ui";

/** Every control here is copied from the design file (390 px boards): sizes, radii, colours and weights are the file's own. */

/**
 * Top row of every screen, in one of the design's three styles:
 *  - default: round back button, an optional step bar ("Step 1 of 2"), then a large title below;
 *  - "tab" (Home, My plan, Weekly plan, Nutrition): a round profile button, the title at 24/800 and a yellow bell that opens Notifications;
 *  - "bar" (Notifications): back button, the title centred, and an action on the right (`right`).
 * `back` says where the arrow goes; the default is Home.
 */
export function Screen({ title, subtitle, kicker, back, progress, header, right, footer, close, titleSub, onBack, children }: { onBack?: () => void; title: string; subtitle?: string; kicker?: string; back?: { href: string; label: string }; progress?: { step: number; of: number }; header?: "tab" | "bar"; right?: ReactNode; footer?: ReactNode; close?: boolean; /** A small line centred under the title in the "bar" header (the design's "21 to 27 December · draft"). */ titleSub?: string; children: ReactNode }) {
  const b = back ?? { href: "/", label: "Home" };
  const goBack = useBack();
  const backButton = (
    <Pressable accessibilityRole="button" accessibilityLabel={close ? "Close" : "Back"} hitSlop={4} onPress={onBack ?? (() => goBack(b.href))} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
      <Icon name={close ? "close" : "back"} size={20} />
    </Pressable>
  );
  const scroll = (
    <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: footer ? 16 : 32, flexGrow: 1 }}>
      {header === "tab" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 48 }}>
          <Link href={"/profile" as never} asChild>
            <Pressable accessibilityRole="button" accessibilityLabel="Your profile" hitSlop={4} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#E4E6EE", alignItems: "center", justifyContent: "center" }}>
              <AvatarIcon size={40} />
            </Pressable>
          </Link>
          <View style={{ flex: 1 }}>
            {kicker ? <Text style={{ fontSize: 12, color: colors.muted }}>{kicker}</Text> : null}
            <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: "800", color: colors.text, letterSpacing: -0.5 }}>{title}</Text>
          </View>
          {right ?? (
            <Link href={"/notifications" as never} asChild>
              <Pressable accessibilityRole="button" accessibilityLabel="Notifications" hitSlop={4} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFC21A", alignItems: "center", justifyContent: "center" }}>
                <Icon name="bell" size={20} />
              </Pressable>
            </Link>
          )}
        </View>
      ) : header === "bar" ? (
        <View style={{ flexDirection: "row", alignItems: "center", height: 48 }}>
          {backButton}
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text accessibilityRole="header" style={{ textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.text }}>{title}</Text>
            {titleSub ? <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>{titleSub}</Text> : null}
          </View>
          <View style={{ minWidth: 44, alignItems: "flex-end" }}>{right}</View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 48 }}>
          {backButton}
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
      )}
      {header ? (subtitle ? <Text style={[ui.body, { marginTop: 8 }]}>{subtitle}</Text> : null) : (
        <View style={{ marginTop: 10 }}>
          <Text accessibilityRole="header" style={ui.title}>{title}</Text>
          {subtitle ? <Text style={ui.body}>{subtitle}</Text> : null}
        </View>
      )}
      {children}
    </ScrollView>
  );
  // a footer stays put at the bottom of the screen while the page scrolls (the design pins "Send list to cook" and similar bars)
  if (!footer) return scroll;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {scroll}
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14, backgroundColor: colors.page, borderTopWidth: 1, borderTopColor: colors.border }}>{footer}</View>
    </View>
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
export function Chip({ label, on, onPress, accessibilityLabel, disabled, radio }: { label: string; on?: boolean; radio?: boolean; onPress?: () => void; accessibilityLabel?: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole={radio ? "radio" : "button"} accessibilityLabel={accessibilityLabel ?? label} accessibilityState={radio ? { checked: !!on, disabled: !!disabled } : { selected: !!on, disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
      style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.ink : colors.card, borderWidth: 1.5, borderColor: on ? colors.ink : colors.borderStrong, opacity: disabled ? 0.45 : 1 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "#fff" : colors.text }}>{label}</Text>
    </Pressable>
  );
}

export function Notice({ kind, text }: { kind: "notice" | "error"; text: string }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion={kind === "error" ? "assertive" : "polite"} style={[ui.error, kind === "notice" && { backgroundColor: colors.limeTint }]}>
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
  const input = useRef<ComponentRef<typeof RNTextInput>>(null);
  return (
    // the whole card is the tap target, not only the figure inside it
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={{ width: "48.5%", backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>{label}{optional ? " (optional)" : ""}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
        <NumberInput inputRef={input} label={label} value={value} onChangeText={onChangeText} />
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.muted }}>{unit}</Text>
      </View>
    </Pressable>
  );
}

function NumberInput({ inputRef, label, value, onChangeText }: { inputRef: Ref<ComponentRef<typeof RNTextInput>>; label: string; value: string; onChangeText: (t: string) => void }) {
  return <TextInput ref={inputRef} accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder="–" placeholderTextColor={colors.muted} keyboardType="decimal-pad" style={{ minWidth: 40, padding: 0, marginTop: 2, fontSize: 22, fontWeight: "800", color: colors.text }} />;
}

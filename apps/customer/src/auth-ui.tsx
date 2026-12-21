import type React from "react";
import { useRef } from "react";
import { Pressable, TextInput as NativeInput, View } from "react-native";
import Svg, { Circle, Rect } from "react-native-svg";
import { CODE_LENGTH, codeDigits, displayNumber } from "@core/auth/code-entry";
import { Text, TextInput } from "./ui";
import { colors } from "./theme";

/** The pieces boards 19 (Sign up) and 20 (Sign in) share: the plates banner, the +91 field, the six code boxes, "or" and the Google button. */

/** The lime banner with three plates (design: 350 by 150, rounded 28). Decorative, so hidden from screen readers. */
export function AuthBanner({ height = 150 }: { height?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ borderRadius: 28, overflow: "hidden", backgroundColor: colors.limeTint, height }}>
      <Svg width="100%" height="100%" viewBox="0 0 350 150" preserveAspectRatio="xMidYMid slice">
        <Rect width="350" height="150" fill={colors.limeTint} />
        {[[88, 75, 37], [175, 75, 52], [262, 75, 37]].map(([x, y, r]) => (
          <Circle key={x} cx={x} cy={y} r={r} fill="#fff" stroke={colors.border} strokeWidth={2} />
        ))}
        <Circle cx="80" cy="72" r="22" fill="#D9C97A" />
        <Circle cx="98" cy="62" r="12" fill="#E8C98E" />
        <Circle cx="92" cy="92" r="7" fill="#5FA21A" />
        <Circle cx="165" cy="80" r="26" fill="#F0A24A" />
        <Circle cx="198" cy="58" r="16" fill="#E8C98E" />
        <Circle cx="196" cy="98" r="10" fill="#5FA21A" />
        <Circle cx="262" cy="75" r="24" fill="#F2C94C" />
        <Circle cx="262" cy="75" r="10" fill="#5FA21A" />
        <Circle cx="280" cy="90" r="9" fill="#F4EFE0" />
      </Svg>
    </View>
  );
}

/** The design's mobile field: a "+91" cell, a divider, then the number in two groups of five. */
export function PhoneField({ value, onChange, editable = true }: { value: string; onChange: (v: string) => void; editable?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, overflow: "hidden" }}>
      <View style={{ width: 52, height: "100%", alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderRightColor: colors.border }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>+91</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={(t) => onChange(displayNumber(t))}
        editable={editable}
        placeholder="Enter your number"
        placeholderTextColor="#9399AE"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={14}
        accessibilityLabel="Mobile number, 10 digits after +91"
        style={{ flex: 1, height: "100%", paddingHorizontal: 14, fontSize: 15, color: colors.text }}
      />
    </View>
  );
}

/**
 * Six boxes drawn from one real input laid over them, so a phone can fill the whole code from the SMS and paste works. A box with a digit
 * gets the lime outline, as in the board. The boxes themselves are hidden from screen readers; the input is the one control.
 */
export function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<React.ComponentRef<typeof NativeInput>>(null);
  const digits = codeDigits(value);
  return (
    <Pressable accessible={false} onPress={() => ref.current?.focus()} style={{ flexDirection: "row", justifyContent: "space-between" }}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => {
        const d = digits[i];
        return (
          <View key={i} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ width: 50, height: 58, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: d ? 2 : 1, borderColor: d ? colors.limeDark : colors.border }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>{d ?? ""}</Text>
          </View>
        );
      })}
      <NativeInput
        ref={ref}
        value={digits}
        onChangeText={(t) => onChange(codeDigits(t))}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        textContentType="oneTimeCode"
        maxLength={CODE_LENGTH}
        caretHidden
        accessibilityLabel="Code we sent you, 6 digits"
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, fontSize: 16 }}
      />
    </Pressable>
  );
}

/** "──── or ────". */
export function OrDivider() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 14 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      <Text style={{ fontSize: 12, color: colors.muted }}>or</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
    </View>
  );
}

/** A full-width pill: green (Sign up's "Send code"), dark (Sign in's "Sign in") or white with an outline ("Continue with Google"). */
export function AuthButton({ label, onPress, tone, disabled }: { label: string; onPress: () => void; tone: "green" | "dark" | "white"; disabled?: boolean }) {
  const bg = tone === "green" ? colors.limeDark : tone === "dark" ? colors.ink : colors.card;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={{ height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: bg, borderWidth: tone === "white" ? 1.5 : 0, borderColor: colors.borderStrong, opacity: disabled ? 0.45 : 1 }}>
      <Text style={{ fontSize: 15, fontWeight: "800", color: tone === "white" ? colors.text : "#fff" }}>{label}</Text>
    </Pressable>
  );
}

/** "Already have an account?  Sign in" and "New here?  Create an account": a plain line with a green action. */
export function SwitchLine({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
      <Text style={{ fontSize: 14, color: colors.muted }}>{text}</Text>
      <Pressable accessibilityRole="link" accessibilityLabel={action} hitSlop={10} onPress={onPress} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.limeDark }}>{action}</Text>
      </Pressable>
    </View>
  );
}

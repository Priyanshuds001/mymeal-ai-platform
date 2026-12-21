import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Link } from "expo-router";
import { colors, ui } from "./theme";

export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48, backgroundColor: colors.page, flexGrow: 1 }}>
      <Link href="/" accessibilityLabel="Back to home" style={{ color: colors.brandDark, fontSize: 16, paddingVertical: 8 }}>← Home</Link>
      <Text accessibilityRole="header" style={ui.title}>{title}</Text>
      {subtitle ? <Text style={ui.body}>{subtitle}</Text> : null}
      {children}
    </ScrollView>
  );
}

export function Button({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[ui.button, secondary && { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.brand }, disabled && { opacity: 0.5 }]}>
      <Text style={[ui.buttonText, secondary && { color: colors.brandDark }]}>{label}</Text>
    </Pressable>
  );
}

export function Notice({ kind, text }: { kind: "notice" | "error"; text: string }) {
  return (
    <View accessibilityRole="alert" style={[ui.error, kind === "notice" && { backgroundColor: "#d1fae5" }]}>
      <Text style={[ui.errorText, kind === "notice" && { color: "#064e3b" }]}>{text}</Text>
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" style={{ marginTop: 32 }} />;
}

export const card = { backgroundColor: "#fff", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#d4d4d4", marginTop: 12 } as const;

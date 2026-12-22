import type { ComponentRef, Ref } from "react";
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from "react-native";

/**
 * The design file's font is Plus Jakarta Sans. React Native cannot pick a weight from one custom font, so each weight is its own file;
 * these two wrappers read `fontWeight` from the style and use the matching file. Use them instead of the react-native ones.
 */
const FAMILY: Record<string, string> = {
  "400": "PlusJakartaSans_400Regular",
  "500": "PlusJakartaSans_500Medium",
  "600": "PlusJakartaSans_600SemiBold",
  "700": "PlusJakartaSans_700Bold",
  "800": "PlusJakartaSans_800ExtraBold",
};

export function familyFor(weight: unknown): string {
  const w = weight === "bold" ? "700" : weight === "normal" || weight === undefined ? "400" : String(weight);
  return FAMILY[w] ?? (Number(w) >= 800 ? FAMILY["800"] : Number(w) >= 700 ? FAMILY["700"] : Number(w) >= 600 ? FAMILY["600"] : Number(w) >= 500 ? FAMILY["500"] : FAMILY["400"]);
}

const withFont = (style: TextProps["style"]) => {
  const flat = StyleSheet.flatten(style) ?? {};
  return [flat, { fontFamily: familyFor(flat.fontWeight), fontWeight: undefined }];
};

export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={withFont(style)} />;
}

export function TextInput({ style, ...rest }: TextInputProps & { ref?: Ref<ComponentRef<typeof RNTextInput>> }) {
  return <RNTextInput {...rest} style={withFont(style)} />;
}

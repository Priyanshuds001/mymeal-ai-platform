import { StyleSheet } from "react-native";

export const colors = { brand: "#047857", brandDark: "#065f46", page: "#ecfdf5", text: "#171717", muted: "#404040", border: "#d4d4d4", errorBg: "#fee2e2", errorText: "#7f1d1d" };

export const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page, padding: 20, justifyContent: "center" },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 20, borderWidth: 1, borderColor: "#a7f3d0" },
  wordmark: { fontSize: 22, fontWeight: "700", color: colors.brandDark, marginBottom: 4 },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  body: { fontSize: 16, color: colors.muted, marginTop: 8 },
  label: { fontSize: 14, fontWeight: "600", color: colors.text, marginTop: 16 },
  input: { marginTop: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: colors.text, backgroundColor: "#fff" },
  button: { marginTop: 20, backgroundColor: colors.brand, borderRadius: 10, paddingVertical: 14, alignItems: "center", minHeight: 48, justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  link: { marginTop: 16, alignItems: "center", paddingVertical: 12 },
  linkText: { color: colors.brandDark, fontSize: 16, textDecorationLine: "underline" },
  error: { marginTop: 16, backgroundColor: colors.errorBg, borderRadius: 10, padding: 12 },
  errorText: { color: colors.errorText, fontSize: 16 },
});

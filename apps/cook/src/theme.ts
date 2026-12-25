import { StyleSheet } from "react-native";

/**
 * The design file's tokens, read from "MyMeal AI App Designs (Customer, Cook, Admin).html": page #F0F1F5, text #12142A, dark button
 * and selected chip #0E1020, lime #5FA21A for progress and selection (tint #EAF4D9, check #437B0C), cards white with a #E4E6EE border.
 */
export const colors = {
  page: "#F0F1F5",
  text: "#12142A",
  ink: "#0E1020",
  muted: "#5E637A",
  card: "#FFFFFF",
  border: "#E4E6EE",
  borderStrong: "#CFD3E0",
  track: "#ECEEF3",
  lime: "#5FA21A",
  limeDark: "#437B0C",
  limeTint: "#EAF4D9",
  errorBg: "#FDE8E8",
  errorText: "#9B1C1C",
  // names used by screens written before the design tokens were applied
  brand: "#0E1020",
  brandDark: "#12142A",
};

export const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page, padding: 20, justifyContent: "center" },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: colors.border },
  wordmark: { fontSize: 22, fontWeight: "800", color: colors.text, marginBottom: 4, letterSpacing: -0.4 },
  title: { fontSize: 28, fontWeight: "800", color: colors.text, letterSpacing: -0.6 },
  body: { fontSize: 13, color: colors.muted, marginTop: 4 },
  label: { fontSize: 12, fontWeight: "600", color: colors.muted, marginTop: 14, marginBottom: 6 },
  caps: { fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10 },
  input: { height: 52, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, fontSize: 15, color: colors.text, backgroundColor: colors.card },
  button: { marginTop: 16, backgroundColor: colors.ink, borderRadius: 26, height: 52, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  link: { marginTop: 16, alignItems: "center", paddingVertical: 12 },
  linkText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  error: { marginTop: 14, backgroundColor: colors.errorBg, borderRadius: 18, padding: 12 },
  errorText: { color: colors.errorText, fontSize: 13, fontWeight: "600" },
});

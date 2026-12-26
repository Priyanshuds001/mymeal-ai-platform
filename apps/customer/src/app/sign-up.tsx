import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Redirect, router } from "expo-router";
import { nativeGate } from "@core/auth/native-guard";
import { normalizeIndianMobile } from "@core/auth/phone";
import { AuthBanner, AuthButton, OrDivider, PhoneField, SwitchLine } from "../auth-ui";
import { Icon } from "../icons";
import { googleMessage } from "@core/auth/google-return";
import { outcomeMessage } from "@core/auth/phone-reply";
import { continueWithGoogle, useGoogleOn } from "../google-auth";
import { requestCode } from "../phone-auth";
import { useSession } from "../session";
import { colors, ui } from "../theme";
import { Text } from "../ui";

/**
 * Board 19, "Sign up": the wordmark with a Sign in pill, the plates banner, "Meals planned for you, cooked at home", the mobile number,
 * Send code, Continue with Google, "Already have an account? Sign in" and the terms line. The first sign-in with a number makes the
 * customer account (AC-AUTH-06), so "Send code" leads to the same code screen as Sign in. Until the SMS provider is registered the
 * answer is "not switched on yet" (phone-reply.ts); nothing here says a code was sent when none was.
 * The Terms and Privacy Policy words are plain text as in the board; the customer's own Privacy screen is inside the app after sign-in.
 */
export default function SignUp() {
  const { user } = useSession();
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const googleOn = useGoogleOn();

  if (nativeGate(user, "customer") === "allowed") return <Redirect href="/" />;

  async function send() {
    setError(null);
    setBusy(true);
    const r = await requestCode(number);
    setBusy(false);
    if (r.ok) router.push({ pathname: "/sign-in", params: { phone: normalizeIndianMobile(number) ?? number, sent: "1" } });
    else setError(outcomeMessage(r));
  }

  async function google() {
    setError(null);
    setBusy(true);
    setError(googleMessage(await continueWithGoogle()));
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ padding: 20, paddingBottom: 40, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
              <Icon name="sparkle" size={16} color="#fff" fill="#fff" stroke={1.5} />
            </View>
            <Text style={{ fontSize: 18, fontWeight: "800", color: colors.text, letterSpacing: -0.3 }}>MyMeal AI</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Sign in" hitSlop={6} onPress={() => router.push("/sign-in")}
            style={{ height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>Sign in</Text>
          </Pressable>
        </View>

        <View style={{ marginTop: 14 }}><AuthBanner height={150} /></View>
        <Text accessibilityRole="header" style={{ fontSize: 32, fontWeight: "800", color: colors.text, letterSpacing: -1, lineHeight: 35, marginTop: 14 }}>Meals planned for you, cooked at home</Text>
        <Text style={{ fontSize: 14, color: colors.muted, marginTop: 6 }}>Create an account. We plan safe meals and our team sends a cook to your home.</Text>

        <Text style={[ui.label, { marginTop: 12 }]}>Mobile number</Text>
        <PhoneField value={number} onChange={setNumber} />

        {error ? (
          <View style={ui.error} accessibilityRole="alert">
            <Text style={ui.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={{ marginTop: 12 }}>
          <AuthButton label="Send code" tone="green" disabled={busy} onPress={() => void send()} />
        </View>
        {googleOn ? <><OrDivider /><AuthButton label="Continue with Google" tone="white" disabled={busy} onPress={() => void google()} /></> : null}
        <SwitchLine text="Already have an account?" action="Sign in" onPress={() => router.push("/sign-in")} />
        <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 6 }}>By continuing you agree to the Terms and the Privacy Policy.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

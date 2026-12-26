import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { devSignInAllowed } from "@core/auth/session-user";
import { nativeGate } from "@core/auth/native-guard";
import { RESEND_SECONDS, canSignIn, displayNumber, resendLabel } from "@core/auth/code-entry";
import { AuthBanner, AuthButton, CodeBoxes, OrDivider, PhoneField, SwitchLine } from "../auth-ui";
import { Icon } from "../icons";
import { googleMessage } from "@core/auth/google-return";
import { outcomeMessage } from "@core/auth/phone-reply";
import { continueWithGoogle, useGoogleOn } from "../google-auth";
import { requestCode, verifyCode } from "../phone-auth";
import { useSession } from "../session";
import { devSignInOn, supabase } from "../supabase";
import { colors, ui } from "../theme";
import { Text, TextInput } from "../ui";

/**
 * Board 20, "Sign in": mobile number, the code we sent, "Resend code in 0:24", Sign in, Continue with Google, Create an account.
 * The code path answers "not switched on yet" until an SMS provider is on; the Google button shows once Google is on. Below them, in
 * development builds only, the email and password form carried over from AC-PLN-42 keeps testing possible; it never says which of the two was wrong.
 */
export default function SignIn() {
  const { user } = useSession();
  const params = useLocalSearchParams<{ phone?: string; sent?: string; google?: string }>();
  const [number, setNumber] = useState(displayNumber(params.phone ?? ""));
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(params.sent ? RESEND_SECONDS : 0);
  const [asked, setAsked] = useState(Boolean(params.sent));
  const [error, setError] = useState<string | null>(googleMessage(params.google));
  const [busy, setBusy] = useState(false);
  const googleOn = useGoogleOn();

  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (nativeGate(user, "customer") === "allowed") return <Redirect href="/" />;

  async function send() {
    setError(null);
    setBusy(true);
    const r = await requestCode(number);
    setBusy(false);
    if (r.ok) {
      setAsked(true);
      setLeft(RESEND_SECONDS);
    } else setError(outcomeMessage(r));
  }

  async function signIn() {
    setError(null);
    setBusy(true);
    const r = await verifyCode(number, code);
    setBusy(false);
    if (!r.ok) setError(outcomeMessage(r));
  }

  async function google() {
    setError(null);
    setBusy(true);
    setError(googleMessage(await continueWithGoogle()));
    setBusy(false);
  }

  const wait = resendLabel(left);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ padding: 20, paddingBottom: 40, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 44 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={4} onPress={() => (router.canGoBack() ? router.back() : router.replace("/sign-up"))}
            style={{ position: "absolute", left: 0, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}>
            <Icon name="back" size={20} />
          </Pressable>
          <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: "800", color: colors.text }}>Sign in</Text>
        </View>

        <View style={{ marginTop: 14 }}><AuthBanner height={110} /></View>
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800", color: colors.text, letterSpacing: -0.8, marginTop: 14 }}>Welcome back</Text>
        <Text style={{ fontSize: 14, color: colors.muted, marginTop: 4 }}>Sign in to see today's meals and your cook.</Text>

        <Text style={[ui.label, { marginTop: 12 }]}>Mobile number</Text>
        <PhoneField value={number} onChange={setNumber} />
        <Text style={[ui.label, { marginTop: 14 }]}>Code we sent you</Text>
        <CodeBoxes value={code} onChange={setCode} />

        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>{wait ?? (asked ? "" : "We text you a 6-digit code")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={asked ? "Resend code" : "Send code"} accessibilityState={{ disabled: busy || left > 0 }} disabled={busy || left > 0} hitSlop={8}
            onPress={() => void send()} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: left > 0 ? "#686D84" : colors.limeDark }}>{asked ? "Resend code" : "Send code"}</Text>
          </Pressable>
        </View>

        {error ? (
          <View style={ui.error} accessibilityRole="alert">
            <Text style={ui.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={{ marginTop: 10 }}>
          <AuthButton label="Sign in" tone="dark" disabled={busy || !canSignIn(number, code)} onPress={() => void signIn()} />
        </View>
        {googleOn ? <><OrDivider /><AuthButton label="Continue with Google" tone="white" disabled={busy} onPress={() => void google()} /></> : null}
        <SwitchLine text="New here?" action="Create an account" onPress={() => router.push("/sign-up")} />

        <DevSignIn />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Development builds only (AC-PLN-42, carried over). The answer never says whether the email or the password was wrong. */
function DevSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = devSignInOn && devSignInAllowed({ NODE_ENV: "development", DEV_SIGN_IN: process.env.EXPO_PUBLIC_DEV_SIGN_IN });
  if (!allowed) return null;

  async function submit() {
    setError(null);
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (e) setError("That email and password did not work.");
  }

  return (
    <View style={{ marginTop: 28, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={ui.caps}>Development sign-in (this build only)</Text>
      <TextInput style={ui.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="Email" accessibilityLabel="Email" />
      <View style={{ height: 10 }} />
      <TextInput style={ui.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" placeholder="Password" accessibilityLabel="Password" />
      {error ? (
        <View style={ui.error} accessibilityRole="alert">
          <Text style={ui.errorText}>{error}</Text>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Sign in with email" disabled={busy} onPress={() => void submit()} style={[ui.button, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={ui.buttonText}>Sign in with email</Text>}
      </Pressable>
    </View>
  );
}

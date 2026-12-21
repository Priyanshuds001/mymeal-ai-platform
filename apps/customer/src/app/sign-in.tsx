import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui";
import { Redirect } from "expo-router";
import { devSignInAllowed } from "@core/auth/session-user";
import { nativeGate } from "@core/auth/native-guard";
import { useSession } from "../session";
import { devSignInOn, supabase } from "../supabase";
import { ui } from "../theme";

/**
 * Development sign-in only (AC-PLN-42, carried over): email and password until the SMS provider is registered and the phone-code screen
 * can be built. The answer never says whether the email or the password was wrong.
 */
export default function SignIn() {
  const { user } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (nativeGate(user, "customer") === "allowed") return <Redirect href="/" />;
  const allowed = devSignInOn && devSignInAllowed({ NODE_ENV: "development", DEV_SIGN_IN: process.env.EXPO_PUBLIC_DEV_SIGN_IN });

  async function submit() {
    setError(null);
    if (!allowed) return setError("Sign-in is not available.");
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (e) setError("That email and password did not work.");
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[ui.page, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={ui.wordmark}>MyMeal AI</Text>
          <Text style={ui.title}>Sign in</Text>
          <Text style={ui.body}>Welcome back. Sign in to see today's meals and your cook.</Text>
          {allowed ? (
            <>
              <Text style={ui.label}>Email</Text>
              <TextInput style={ui.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" accessibilityLabel="Email" />
              <Text style={ui.label}>Password</Text>
              <TextInput style={ui.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" accessibilityLabel="Password" />
              {error ? (
                <View style={ui.error} accessibilityRole="alert">
                  <Text style={ui.errorText}>{error}</Text>
                </View>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Sign in" disabled={busy} onPress={() => void submit()} style={[ui.button, busy && { opacity: 0.6 }]}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={ui.buttonText}>Sign in</Text>}
              </Pressable>
            </>
          ) : (
            <Text style={ui.body}>Sign-in with a mobile number is coming soon.</Text>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "../../ui";
import { Redirect, Stack } from "expo-router";
import { nativeGate } from "@core/auth/native-guard";
import { useSession } from "../../session";
import { ui } from "../../theme";

/** AC-NAT-05, 06: every screen in this group is behind the gate. Signed-out goes to sign-in; another role is told this is the wrong app. */
export default function AppLayout() {
  const { user, signOut } = useSession();
  const gate = nativeGate(user, "customer");
  if (gate === "loading") {
    return (
      <View style={ui.page}>
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  }
  if (gate === "sign_in") return <Redirect href="/sign-in" />;
  if (gate === "wrong_app") {
    return (
      <View style={ui.page}>
        <View style={ui.card}>
          <Text style={ui.title}>This app is for customers</Text>
          <Text style={ui.body}>You are signed in with an account for another MyMeal app. Sign out and use the right app.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void signOut()} style={ui.button}>
            <Text style={ui.buttonText}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

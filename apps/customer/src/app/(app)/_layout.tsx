import { useEffect } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "../../ui";
import { Redirect, Tabs } from "expo-router";
import { nativeGate } from "@core/auth/native-guard";
import { loadPlanLimits } from "@core/domain/load-limits";
import { supabase } from "../../supabase";
import { useSession } from "../../session";
import { TabBar } from "../../shell";
import { useTrail } from "../../nav";
import { ui } from "../../theme";

const SECONDARY = ["plan", "pause", "household", "notifications", "fasting", "onboarding/index", "onboarding/[step]", "meal/[key]", "person/[id]", "member/[id]", "skip", "rate/[meal]", "choose-plan", "subscription", "help", "complaint", "privacy", "groceries", "pantry", "meal-history", "address", "start-date", "diet-questions"];

/** AC-NAT-05, 06: every screen in this group is behind the gate. Signed-out goes to sign-in; another role is told this is the wrong app. */
export default function AppLayout() {
  const { user, unreachable, retry, signOut } = useSession();
  const gate = nativeGate(user, "customer");
  useTrail();
  // goals shown here use the same limits as the planner
  useEffect(() => {
    if (gate === "allowed") void loadPlanLimits(supabase);
  }, [gate]);
  if (gate === "loading") {
    if (unreachable) {
      return (
        <View style={ui.page}>
          <View style={ui.card}>
            <Text accessibilityRole="alert" style={ui.title}>We could not connect</Text>
            <Text style={ui.body}>You are still signed in. Check your internet and try again.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={() => void retry()} style={ui.button}>
              <Text style={ui.buttonText}>Try again</Text>
            </Pressable>
          </View>
        </View>
      );
    }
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
  // Expo Router shows only the screens declared here. The five tabs show in the bar; every other screen is reached by a link and has no bar.
  return (
    <Tabs backBehavior="history" tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="today" />
      <Tabs.Screen name="nutrition" />
      <Tabs.Screen name="my-plan" />
      <Tabs.Screen name="profile" />
      {SECONDARY.map((name) => <Tabs.Screen key={name} name={name} options={{ href: null }} />)}
    </Tabs>
  );
}

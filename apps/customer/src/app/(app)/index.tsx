import { Pressable, Text, View } from "react-native";
import { useSession } from "../../session";
import { ui } from "../../theme";

/** Placeholder home. The real screens (household, plan, today) arrive in part 012-B. */
export default function Home() {
  const { signOut } = useSession();
  return (
    <View style={ui.page}>
      <View style={ui.card}>
        <Text style={ui.wordmark}>MyMeal AI</Text>
        <Text style={ui.title}>You are signed in</Text>
        <Text style={ui.body}>Your household and meal plan screens are coming next.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void signOut()} style={ui.button}>
          <Text style={ui.buttonText}>Sign out</Text>
        </Pressable>
      </View>
    </View>
  );
}

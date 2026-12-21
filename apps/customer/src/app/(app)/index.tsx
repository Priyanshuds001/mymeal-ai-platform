import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "../../components";
import { useSession } from "../../session";
import { ui } from "../../theme";

export default function Home() {
  const { signOut } = useSession();
  const router = useRouter();
  return (
    <View style={ui.page}>
      <View style={ui.card}>
        <Text style={ui.wordmark}>MyMeal AI</Text>
        <Text style={ui.title}>Welcome</Text>
        <Text style={ui.body}>Your household and your meal plan.</Text>
        <Button label="Your household" onPress={() => router.push("/household")} />
        <Button label="Today's meals" onPress={() => router.push("/today")} />
        <Button label="Your week" onPress={() => router.push("/plan")} secondary />
        <Button label="Sign out" onPress={() => void signOut()} secondary />
      </View>
    </View>
  );
}

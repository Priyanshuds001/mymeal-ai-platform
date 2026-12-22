import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans";
import { DraftProvider } from "../draft";
import { colors } from "../theme";
import { VisitProvider } from "../visit-state";
import { LogProvider } from "../log-state";
import { useOutboxSync } from "../outbox";

export default function RootLayout() {
  useOutboxSync();
  const [ready] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator accessibilityLabel="Loading" color={colors.lime} />
      </View>
    );
  }
  return (
    <DraftProvider>
      <VisitProvider>
        <LogProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page } }} />
        </LogProvider>
      </VisitProvider>
    </DraftProvider>
  );
}

import { ActivityIndicator, View } from "react-native";
import { Slot } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans";
import { SessionProvider } from "../session";
import { colors } from "../theme";

/** The design file's font, Plus Jakarta Sans, is loaded before the first screen so no text flashes in another font. */
export default function RootLayout() {
  const [ready] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator accessibilityLabel="Loading" color={colors.lime} />
      </View>
    );
  }
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Slot />
    </SessionProvider>
  );
}

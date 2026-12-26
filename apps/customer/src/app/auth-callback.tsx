import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { finishGoogle } from "../google-auth";
import { colors } from "../theme";

// in the browser preview Google's page is a separate window; this hands its answer back and closes it
WebBrowser.maybeCompleteAuthSession();

/** Where Google sign-in returns. Android opens this screen as well as answering the button, and it is the only one if the app was closed meanwhile. */
export default function AuthCallback() {
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  useEffect(() => {
    let live = true;
    void finishGoogle({ code, error }).then((refusal) => {
      if (live) router.replace(refusal ? { pathname: "/sign-in", params: { google: refusal } } : "/");
    });
    return () => { live = false; };
  }, [code, error]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator accessibilityLabel="Signing you in" color={colors.lime} />
    </View>
  );
}

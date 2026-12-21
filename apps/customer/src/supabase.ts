import "react-native-url-polyfill/auto";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";
import { createSessionStorage } from "@core/auth/secure-session-storage";
import { nativeEnv } from "@core/supabase/native-env";

/**
 * AC-NAT-02, 04: the database as the signed-in person. Only the project address and the publishable key are here; the session is kept in
 * the phone's secure store. Expo copies a setting into the app only when it is written out in full as `process.env.EXPO_PUBLIC_NAME`,
 * so each one is named here and passed on; nativeEnv checks them.
 */
const { url, publishableKey } = nativeEnv({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

export const supabase = createClient(url, publishableKey, {
  db: { schema: "mymeal" },
  auth: {
    storage: createSessionStorage({
      getItemAsync: (k) => SecureStore.getItemAsync(k),
      setItemAsync: (k, v) => SecureStore.setItemAsync(k, v),
      deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
    }),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export const devSignInOn = __DEV__ && process.env.EXPO_PUBLIC_DEV_SIGN_IN === "1";

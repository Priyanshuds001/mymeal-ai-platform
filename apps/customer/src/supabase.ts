import "react-native-url-polyfill/auto";
import "./secure-random";
import { Platform } from "react-native";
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

/**
 * On a phone the session lives in the secure store. A browser has none, so the browser preview (development only) uses the page's own
 * storage; the shipped apps are native and never take that path.
 */
const secureStore =
  Platform.OS === "web"
    ? {
        getItemAsync: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
        setItemAsync: async (k: string, v: string) => void globalThis.localStorage?.setItem(k, v),
        deleteItemAsync: async (k: string) => void globalThis.localStorage?.removeItem(k),
      }
    : {
        getItemAsync: (k: string) => SecureStore.getItemAsync(k),
        setItemAsync: (k: string, v: string) => SecureStore.setItemAsync(k, v),
        deleteItemAsync: (k: string) => SecureStore.deleteItemAsync(k),
      };

export const supabase = createClient(url, publishableKey, {
  db: { schema: "mymeal" },
  auth: {
    storage: createSessionStorage(secureStore),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
});

export const devSignInOn = __DEV__ && process.env.EXPO_PUBLIC_DEV_SIGN_IN === "1";

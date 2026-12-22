import "react-native-url-polyfill/auto";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";
import { createSessionStorage } from "@core/auth/secure-session-storage";
import { nativeEnv } from "@core/supabase/native-env";

/** AC-NAT-02, 04: the database as the signed-in cook. Only the project address and the publishable key are here. */
const { url, publishableKey } = nativeEnv({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

// A browser has no secure store; the browser preview (development only) uses the page's own storage.
export const secureStore =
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
  auth: { storage: createSessionStorage(secureStore), autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

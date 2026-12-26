import { Platform } from "react-native";
import * as Crypto from "expo-crypto";

/**
 * React Native has no WebCrypto, and without it Supabase makes the secret behind Google sign-in from Math.random and sends it unhashed.
 * This gives it the phone's own secure random numbers and SHA-256. Imported first by supabase.ts.
 */
const g = globalThis as unknown as { crypto?: { getRandomValues?: unknown; subtle?: unknown } };
if (Platform.OS !== "web") {
  g.crypto ??= {};
  g.crypto.getRandomValues ??= Crypto.getRandomValues;
  g.crypto.subtle ??= { digest: (_: string, data: BufferSource) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) };
}

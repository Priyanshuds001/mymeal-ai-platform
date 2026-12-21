/**
 * AC-NAT-04: the only Supabase settings a native app may hold: the project address and the publishable key.
 * Settings that start with EXPO_PUBLIC_ are copied into the app a customer downloads, so a service-role key
 * named that way would ship to every phone. This refuses to start if one exists, and never repeats a value.
 */
type Source = Record<string, string | undefined>;

const need = (src: Source, name: string): string => {
  const v = src[name]?.trim();
  if (!v) throw new Error(`${name} is not set. Add it to the app's .env file.`);
  return v;
};

export function nativeEnv(src: Source): { url: string; publishableKey: string } {
  for (const [name, value] of Object.entries(src)) {
    if (name.startsWith("EXPO_PUBLIC_") && /service[_-]?role/i.test(name) && value?.trim()) {
      throw new Error(`${name} looks like a service-role key. Remove it: settings that start with EXPO_PUBLIC_ are bundled into the app.`);
    }
  }
  const raw = need(src, "EXPO_PUBLIC_SUPABASE_URL");
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("EXPO_PUBLIC_SUPABASE_URL is not a valid URL.");
  }
  if (u.protocol !== "https:") throw new Error("EXPO_PUBLIC_SUPABASE_URL must start with https.");
  return { url: u.origin, publishableKey: need(src, "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY") };
}

/**
 * The Supabase settings, checked once and in one place. Errors name the setting and never repeat its value,
 * so a key cannot end up in a log or an error page.
 */
type Source = Record<string, string | undefined>;

const need = (src: Source, name: string): string => {
  const v = src[name]?.trim();
  if (!v) throw new Error(`${name} is not set. Add it to .env.local.`);
  return v;
};

function httpsUrl(src: Source): string {
  const raw = need(src, "NEXT_PUBLIC_SUPABASE_URL");
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
  }
  if (u.protocol !== "https:") throw new Error("NEXT_PUBLIC_SUPABASE_URL must start with https.");
  return u.origin;
}

/** Safe for the browser: the project address and the publishable key. */
export function publicEnv(src: Source = process.env) {
  return { url: httpsUrl(src), publishableKey: need(src, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") };
}

/** Server only: the service-role key bypasses row-level security. Never import this from a client component. */
export function adminEnv(src: Source = process.env) {
  return { url: httpsUrl(src), serviceRoleKey: need(src, "SUPABASE_SERVICE_ROLE_KEY") };
}

/** Google sign-in, the parts with no phone or network in them. No server code here: the phone app imports it. */

/** What came back from Google's page. "cancelled" is the person closing it or saying no, which is not an error to show. */
export type GoogleReturn = { kind: "code"; code: string } | { kind: "cancelled" } | { kind: "failed" };

export function readGoogleReturn(params: { code?: unknown; error?: unknown }): GoogleReturn {
  if (typeof params.code === "string" && params.code) return { kind: "code", code: params.code };
  return params.error === "access_denied" ? { kind: "cancelled" } : { kind: "failed" };
}

/** Supabase answers in the query, or for some errors in the part after "#". */
export function paramsFromUrl(url: string): { code?: string; error?: string } {
  const out: Record<string, string> = {};
  const rest = url.slice(url.search(/[?#]/) >>> 0);
  new URLSearchParams(rest.replace(/^[?#]/, "").replace(/[?#]/g, "&")).forEach((v, k) => { out[k] ??= v; });
  return { code: out.code, error: out.error };
}

/** From Supabase's public list of sign-in methods, so the button appears once Google is switched on there, with no new app version. */
export const googleSwitchedOn = (settings: unknown): boolean => (settings as { external?: { google?: unknown } } | null)?.external?.google === true;

/** Runs `work` once for each code. On Android the same return reaches the app twice, and a code can be used only once. */
export function oncePerCode<T>(work: (code: string) => Promise<T>): (code: string) => Promise<T> {
  let last: { code: string; result: Promise<T> } | null = null;
  return (code) => {
    if (last?.code !== code) last = { code, result: work(code) };
    return last.result;
  };
}

export type GoogleRefusal = "failed" | "inactive" | "different_app";
const REFUSAL_WORDS: Record<GoogleRefusal, string> = {
  failed: "Google sign-in did not work. Check your internet and try again.",
  inactive: "This account is switched off. Ask the MyMeal team.",
  different_app: "This Google account is registered for a different app.",
};
/** The line to show. The reason can arrive in a link, so only the known ones have words; the link's own text is never shown. */
export const googleMessage = (reason: unknown): string | null => (typeof reason === "string" && Object.hasOwn(REFUSAL_WORDS, reason) ? REFUSAL_WORDS[reason as GoogleRefusal] : null);

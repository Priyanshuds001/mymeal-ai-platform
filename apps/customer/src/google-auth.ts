import { useEffect, useState } from "react";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { googleSwitchedOn, type GoogleRefusal, oncePerCode, paramsFromUrl, readGoogleReturn } from "@core/auth/google-return";
import { supabase } from "./supabase";

/**
 * Continue with Google (AC-AUTH-06, 08). Google's page opens in the phone's own browser sheet; Supabase checks the account and returns
 * to `mymeal://auth-callback` with a one-time code, which only this phone can swap for a session (PKCE). No Google key is in the app.
 */
/** null: signed in, or the person closed Google's page. Otherwise why not; googleMessage has the words. */
export type GoogleResult = GoogleRefusal | null;

const finish = oncePerCode<GoogleResult>(async (code) => {
  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return "failed";
    // the same two refusals a mobile code gets (AC-AUTH-11, 20)
    const { data: row, error: readError } = await supabase.from("users").select("role, active").eq("id", data.user.id).maybeSingle();
    const refusal: GoogleResult = readError ? "failed" : !row?.active ? "inactive" : row.role !== "customer" ? "different_app" : null;
    if (refusal) await supabase.auth.signOut({ scope: "local" });
    return refusal;
  } catch {
    return "failed";
  }
});

export async function finishGoogle(params: { code?: unknown; error?: unknown }): Promise<GoogleResult> {
  const back = readGoogleReturn(params);
  return back.kind === "code" ? finish(back.code) : back.kind === "cancelled" ? null : "failed";
}

export async function continueWithGoogle(): Promise<GoogleResult> {
  try {
    const redirectTo = Linking.createURL("auth-callback");
    // the account is always asked for: a phone may be shared by a family
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } } });
    if (error || !data.url) return "failed";
    const back = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    return back.type === "success" ? await finishGoogle(paramsFromUrl(back.url)) : null;
  } catch {
    return "failed";
  }
}

/** True once Google is switched on in Supabase. Until then, or with no internet, the button is not shown. */
export function useGoogleOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" } })
      .then((r) => r.json())
      .then((s) => { if (live) setOn(googleSwitchedOn(s)); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return on;
}

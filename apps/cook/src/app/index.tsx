import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { readMe } from "../cook-data";
import { hasDay } from "../saved-day";
import { supabase } from "../supabase";

/** A signed-in cook starts on Today, also with no connection, where the saved day is (spec 024 AC-OFF-01). */
async function start() {
  const { data, error } = await supabase.auth.getSession();
  if (!data.session && error?.name !== "AuthRetryableFetchError") return "/sign-in" as const;
  if (await hasDay()) return "/today" as const;
  return data.session && (await readMe()).ok ? ("/today" as const) : ("/sign-in" as const);
}

export default function Index() {
  const [to, setTo] = useState<"/today" | "/sign-in" | null>(null);
  useEffect(() => {
    void start().then(setTo, () => setTo("/sign-in"));
  }, []);
  return to ? <Redirect href={to} /> : null;
}

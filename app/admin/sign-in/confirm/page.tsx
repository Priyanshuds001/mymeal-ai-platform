"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepSession } from "../actions";

/** Where the emailed link lands. The session is in the part of the address after "#", which only the browser can read. */
export default function Page() {
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const part = new URLSearchParams(window.location.hash.slice(1));
    const access = part.get("access_token");
    const refresh = part.get("refresh_token");
    // the tokens do not stay in the address bar or the history
    window.history.replaceState(null, "", window.location.pathname);
    const done = async () => {
      if (!access || !refresh) return setProblem("That link has been used or has expired.");
      const result = await keepSession(access, refresh);
      if (result?.error) setProblem(result.error);
    };
    void done();
  }, []);
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif" }}>
      {problem ? <p role="alert">{problem} <Link href="/admin/sign-in">Ask for a new link</Link></p> : <p>Signing you in…</p>}
    </main>
  );
}

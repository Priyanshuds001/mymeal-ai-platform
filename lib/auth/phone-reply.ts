/** What the app does with the server's answer to a sign-in request. No server code here: the phone app imports it. */
export type Outcome =
  | { ok: true }
  | { ok: false; reason: "invalid_number" | "code_wrong" | "not_enabled" | "not_sent" | "different_app" | "inactive" | "failed" }
  | { ok: false; reason: "too_many_requests" | "locked"; retryAfterSec: number };

export function outcomeFromReply(reply: unknown): Outcome {
  const r = reply as { status?: unknown; retryAfterSec?: unknown } | null;
  const wait = typeof r?.retryAfterSec === "number" ? r.retryAfterSec : 60;
  switch (r?.status) {
    case "sent":
    case "ok":
      return { ok: true };
    case "invalid_number":
    case "code_wrong":
    case "not_enabled":
    case "not_sent":
    case "different_app":
    case "inactive":
      return { ok: false, reason: r.status };
    case "too_many_requests":
    case "locked":
      return { ok: false, reason: r.status, retryAfterSec: wait };
    default:
      return { ok: false, reason: "failed" };
  }
}

/** On a bad connection a request can hang for good; after this the person is told to try again. */
const ASK_TIMEOUT_MS = 20_000;

/** What the customer and cook apps both send and receive. `base` is the website's address; null means it was not reached. */
export async function askPhoneRoute(base: string | undefined, body: Record<string, string>): Promise<unknown> {
  if (!base) return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ASK_TIMEOUT_MS);
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/auth/phone`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The session the server opened for a right code. */
export function tokensFromReply(reply: unknown): { access_token: string; refresh_token: string } | null {
  const { accessToken, refreshToken } = (reply ?? {}) as { accessToken?: unknown; refreshToken?: unknown };
  return typeof accessToken === "string" && accessToken && typeof refreshToken === "string" && refreshToken ? { access_token: accessToken, refresh_token: refreshToken } : null;
}

const minutes = (sec: number) => `${Math.max(1, Math.ceil(sec / 60))} minute${sec > 60 ? "s" : ""}`;

/** The line shown under the form for a refused attempt. Never says whether a number has an account (AC-AUTH-02). */
export function outcomeMessage(o: Extract<Outcome, { ok: false }>): string {
  switch (o.reason) {
    case "invalid_number":
      return "Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.";
    case "code_wrong":
      return "That code is wrong or expired. Ask for a new one.";
    case "too_many_requests":
      return `Too many codes asked for. Try again in ${minutes(o.retryAfterSec)}.`;
    case "locked":
      return `Too many wrong codes. Try again in ${minutes(o.retryAfterSec)}.`;
    case "different_app":
      return "This number is registered for a different app.";
    case "inactive":
      return "This account is switched off. Ask the MyMeal team.";
    case "failed":
      return "That did not work. Check your internet and try again.";
    case "not_sent":
      return "We could not send the code just now. Try again in a few minutes.";
    case "not_enabled":
      return "Codes by text message are not switched on yet. Ask the MyMeal team.";
  }
}

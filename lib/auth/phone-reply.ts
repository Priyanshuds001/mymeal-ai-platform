/** What the app does with the server's answer to a sign-in request. No server code here: the phone app imports it. */
export type Outcome =
  | { ok: true }
  | { ok: false; reason: "invalid_number" | "code_wrong" | "not_enabled" | "different_app" | "inactive" | "failed" }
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

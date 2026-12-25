import { capital } from "./screens/format";

export interface CustomerStatusInput {
  status: string | null;
  trialEnds: string | null;
  cooks: string[];
  /** Deleted by staff and not started again since (0102). */
  deleted?: boolean;
}

/** The status shown for a home on the Customers screen. */
export function customerStatus(r: CustomerStatusInput, today: string) {
  if (r.deleted) return { key: "deleted", label: "Deleted", tone: "grey" as const };
  if (r.status === "paused") return { key: "paused", label: "Paused", tone: "amber" as const };
  if (r.status === "cancelled" || r.status === "expired") return { key: "ended", label: capital(r.status), tone: "grey" as const };
  if (r.trialEnds && r.trialEnds >= today) return { key: "trial", label: "Trial", tone: "blue" as const };
  if (r.status === "active") return r.cooks.length ? { key: "active", label: "Active", tone: "green" as const } : { key: "nocook", label: "Needs a cook", tone: "red" as const };
  return { key: "none", label: r.status ? "Payment pending" : "No plan", tone: "grey" as const };
}

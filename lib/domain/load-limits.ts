import { setPlanLimits, type PlanLimits } from "./targets";

interface Rpc {
  rpc(fn: "plan_limits"): PromiseLike<{ data: unknown; error: unknown }>;
}

/** Reads the saved limits and switch. When they cannot be read the built-in limits apply and generation stays on (AC-ADX-16). */
export async function loadPlanLimits(db: unknown): Promise<{ generation: boolean }> {
  try {
    const { data, error } = await (db as Rpc).rpc("plan_limits");
    const saved = error ? null : (data as (Partial<PlanLimits> & { generation?: boolean }) | null);
    setPlanLimits(saved);
    return { generation: saved?.generation !== false };
  } catch {
    setPlanLimits(null);
    return { generation: true };
  }
}

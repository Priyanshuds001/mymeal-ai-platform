import type { PlanDb } from "../plan-review/supabase-port";
import { fromRows, toAnswersPayload, type OnboardingRows } from "./from-rows";
import type { OnboardingPort } from "./ports";
import type { ChangeRecord, ConsentRecord, HouseholdAnswers } from "./types";

export type FlushResult = { ok: true } | { ok: false; error: "stale" | "no_consent" | "save_failed" };

type Row = Record<string, unknown>;

/** The sentence a refusal is mapped from is written in migration 0017; raw database text never reaches the customer. */
function refusal(message: string): "stale" | "no_consent" | "save_failed" {
  if (/changed somewhere else/i.test(message)) return "stale";
  if (/consent is needed/i.test(message)) return "no_consent";
  return "save_failed";
}

/**
 * Onboarding storage on Supabase (spec 004, part 2b). One instance serves ONE request.
 *
 * The rules in `service.ts` call `save`, `appendConsent` and `appendChange` one after another. Doing each as its own database call
 * would let a save succeed and its consent or change record be lost (AC-ONB-36). So those three only collect what happened, and
 * `flush()` sends everything in one `save_household_answers` call, which saves it all or none of it. The caller flushes once
 * the rules have finished and shows the customer a refusal if there is one.
 */
export class SupabaseOnboardingPort implements OnboardingPort {
  private loaded: (HouseholdAnswers & { version: number }) | null = null;
  private pending: HouseholdAnswers | null = null;
  private consents: ConsentRecord[] = [];
  private changes: ChangeRecord[] = [];

  constructor(private readonly deps: { db: PlanDb; householdId: string }) {}

  private async rows(table: string, where: Record<string, string | string[]>, order?: { column: string; ascending: boolean }): Promise<Row[]> {
    const { data, error } = await this.deps.db.select(table, where, order);
    if (error) throw new Error("onboarding_unavailable");
    return data ?? [];
  }

  async load(householdId: string): Promise<HouseholdAnswers | null> {
    if (this.pending && this.pending.id === householdId) return structuredClone(this.pending);
    if (householdId !== this.deps.householdId) return null;
    const [household] = await this.rows("households", { id: householdId });
    if (!household) return null;
    const profiles = await this.rows("health_profiles", { household_id: householdId }, { column: "created_at", ascending: true });
    const ids = profiles.map((p) => p.id as string);
    const holder = profiles.find((p) => p.is_account_holder);
    const [allergies, fasting, prefs] = ids.length
      ? await Promise.all([
          this.rows("allergies", { profile_id: ids }),
          this.rows("fasting_days", { profile_id: ids }),
          holder ? this.rows("food_preferences", { profile_id: holder.id as string }) : Promise.resolve([] as Row[]),
        ])
      : [[], [], []];
    const answers = fromRows({
      household: { id: household.id as string, answers_version: Number(household.answers_version) },
      profiles: profiles as unknown as OnboardingRows["profiles"],
      allergies: allergies as unknown as OnboardingRows["allergies"],
      fasting: fasting as unknown as OnboardingRows["fasting"],
      preferences: (prefs[0] as unknown as OnboardingRows["preferences"]) ?? null,
    });
    this.loaded = answers;
    return structuredClone(answers);
  }

  async save(h: HouseholdAnswers, _opts: { health: boolean }): Promise<void> {
    void _opts;
    this.pending = { ...structuredClone(h), version: this.loaded?.version ?? h.version };
  }

  async appendConsent(r: ConsentRecord): Promise<void> {
    this.consents.push(r);
  }

  async consentRecords(householdId: string, memberId: string): Promise<ConsentRecord[]> {
    const stored = householdId === this.deps.householdId ? await this.rows("consent_records", { profile_id: memberId }, { column: "seq", ascending: true }) : [];
    const fromDb: ConsentRecord[] = stored.map((r) => ({
      householdId,
      memberId,
      action: r.action as ConsentRecord["action"],
      version: r.version as string,
      purpose: "plan_meals",
      at: r.created_at as string,
    }));
    return [...fromDb, ...this.consents.filter((c) => c.householdId === householdId && c.memberId === memberId)];
  }

  async appendChange(c: ChangeRecord): Promise<void> {
    this.changes.push(c);
  }

  /** Writes everything this request collected, in one transaction. Call once, after the rules have finished. */
  async flush(): Promise<FlushResult> {
    const doc = this.pending ?? (this.consents.length || this.changes.length ? this.loaded : null);
    if (!doc) return { ok: true };
    const consents = this.consents;
    const changes = this.changes;
    this.pending = null;
    this.consents = [];
    this.changes = [];
    const { error } = await this.deps.db.rpc("save_household_answers", {
      p_household: this.deps.householdId,
      p_expected_version: doc.version,
      p_answers: toAnswersPayload(doc),
      p_changes: changes.map((c) => ({ profile_id: c.memberId, field: c.field, effect: c.effect, kind: c.kind })),
      p_consent: consents.map((c) => ({ profile_id: c.memberId, action: c.action, version: c.version })),
    });
    this.loaded = null;
    return error ? { ok: false, error: refusal(error.message) } : { ok: true };
  }
}

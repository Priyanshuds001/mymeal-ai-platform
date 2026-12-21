import type { ChangeRecord, ConsentRecord, HouseholdAnswers } from "./types";
import type { OnboardingPort } from "./ports";

/** In-memory port. `healthWrites` counts saves that carried health data, so a test can prove nothing was written. */
export class MemoryOnboardingPort implements OnboardingPort {
  households = new Map<string, HouseholdAnswers>();
  consents: ConsentRecord[] = [];
  changes: ChangeRecord[] = [];
  healthWrites = 0;

  async load(id: string) {
    const h = this.households.get(id);
    return h ? structuredClone(h) : null;
  }
  async save(h: HouseholdAnswers, opts: { health: boolean }) {
    if (opts.health) this.healthWrites++;
    this.households.set(h.id, structuredClone(h));
  }
  async appendConsent(r: ConsentRecord) {
    this.consents.push(r);
  }
  async consentRecords(householdId: string, memberId: string) {
    return this.consents.filter((c) => c.householdId === householdId && c.memberId === memberId);
  }
  async appendChange(c: ChangeRecord) {
    this.changes.push(c);
  }
}
